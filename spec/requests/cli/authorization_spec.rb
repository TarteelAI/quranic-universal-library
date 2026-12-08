# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The qul CLI's sign-in, whatever the page groups: the consent page /cli/authorize
# (Cli::AuthorizationsController) issues a one-time code, POST /api/cli/token exchanges it with its PKCE
# verifier for a Bearer token, GET /api/cli/me reads it and DELETE /api/cli/token revokes it
# (Api::Cli::TokensController). The JSON endpoints set no cookie, and nothing enqueues a job.
RSpec.describe 'CLI sign-in (/cli/authorize, /api/cli/token, /api/cli/me)', type: :request do
  include DownloadFiles
  include ActiveJob::TestHelper
  include ActiveSupport::Testing::TimeHelpers
  include Devise::Test::IntegrationHelpers

  let(:user) { create_account }
  let(:verifier) { SecureRandom.urlsafe_base64(48) }
  let(:challenge) { Base64.urlsafe_encode64(OpenSSL::Digest::SHA256.digest(verifier), padding: false) }
  let(:callback) { 'http://127.0.0.1:53682/callback' }
  let(:pkce) { { code_challenge: challenge, code_challenge_method: 'S256' } }
  let(:authorize_path) do
    "/cli/authorize?#{{ redirect_uri: callback, state: 'spec-state', client_name: 'qul on spec', **pkce }.to_query}"
  end
  let(:manual_path) { "/cli/authorize?#{{ mode: 'manual', **pkce }.to_query}" }
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }

  def allow_cli(path = authorize_path, headers: {})
    post path, params: { decision: 'allow' }, headers:
  end

  # The code the last POST /cli/authorize sent to the callback.
  def issued_code
    expect(response).to have_http_status(:found)
    uri = URI(response.location)
    expect(uri.to_s).to start_with("#{callback}?")
    query = Rack::Utils.parse_query(uri.query)
    expect(query).to match('code' => String, 'state' => 'spec-state')
    query['code']
  end

  def exchange(code, code_verifier: verifier, redirect_uri: callback)
    post '/api/cli/token', params: { code:, code_verifier:, redirect_uri: }.compact, as: :json
    expect(response.headers).not_to have_key('Set-Cookie')
  end

  def api(method, path, token)
    public_send(method, path, headers: { 'Authorization' => "Bearer #{token}" })
    expect(response.headers).not_to have_key('Set-Cookie')
  end

  def expect_oauth_error(status, error)
    expect(response).to have_http_status(status)
    expect(response.parsed_body).to include('error' => error, 'error_description' => be_present)
  end

  [[], PageGroups::GROUPS].each do |groups|
    describe "with page groups #{groups.inspect}", page_groups: groups do
      it 'signs a signed-out user in through Devise and back to consent, sends a code to the callback, and ' \
         'exchanges it for a token that works until it is revoked' do
        user
        clear_enqueued_jobs # the account's welcome email

        get authorize_path
        expect(response).to redirect_to("/users/sign_in?#{{ user_return_to: authorize_path }.to_query}")
        follow_redirect!
        post '/users/sign_in', params: { user: { email: user.email, password: DownloadFiles::PASSWORD } }
        expect(response).to redirect_to(authorize_path)
        follow_redirect!

        expect(response).to have_http_status(:ok)
        expect(inertia).to render_component('cli/AuthorizePage')
        expect(inertia.props).to include(clientName: 'qul on spec', account: user.email, callback:, problems: [],
                                         code: nil, action: authorize_path, ttlMinutes: 5,)
        expect(response.body).to include('<meta name="robots" content="noindex')

        allow_cli
        code = issued_code
        expect(CliAuthorizationCode.where(user:).sole.code_digest).to eq(OpenSSL::Digest::SHA256.hexdigest(code))

        exchange(code)
        expect(response).to have_http_status(:created)
        expect(response.headers['Cache-Control']).to include('no-store')
        body = response.parsed_body
        expect(body).to include('token_type' => 'Bearer', 'scope' => 'read', 'expires_at' => be_present)
        token = body['access_token']
        expect(CliToken.where(user:).sole).to have_attributes(name: 'qul on spec', token_prefix: token[0, 12],
                                                              token_digest: OpenSSL::Digest::SHA256.hexdigest(token),)

        api(:get, '/api/cli/me', token)
        expect(response).to have_http_status(:ok)
        expect(response.parsed_body).to include(
          'user' => { 'name' => 'Spec', 'email' => user.email },
          'token' => include('name' => 'qul on spec', 'prefix' => token[0, 12], 'scopes' => ['read']),
          'download_mode' => 'sign_in',
        )

        api(:delete, '/api/cli/token', token)
        expect(response).to have_http_status(:no_content)

        api(:get, '/api/cli/me', token)
        expect_oauth_error(:unauthorized, 'invalid_token')
        expect(response.headers['WWW-Authenticate']).to start_with('Bearer')
        expect(enqueued_jobs).to be_empty
      end

      it 'shows the code on the page in manual mode, which exchanges without a redirect_uri' do
        sign_in user

        get manual_path
        expect(inertia.props).to include(callback: nil, problems: [], code: nil, action: manual_path)

        allow_cli(manual_path, headers: inertia_headers)
        expect(response).to have_http_status(:ok)
        expect(inertia).to render_component('cli/AuthorizePage')
        code = inertia.props[:code]
        expect(code).to match(/\A[A-Za-z0-9_-]{43}\z/)

        exchange(code, redirect_uri: callback)
        expect_oauth_error(:bad_request, 'invalid_grant')

        allow_cli(manual_path)
        exchange(inertia.props[:code], redirect_uri: nil)
        expect(response).to have_http_status(:created)
      end
    end
  end

  describe 'a signed-in user' do
    before { sign_in user }

    it 'sees the consent rendered on the server' do
      SsrServer.with_ssr { get authorize_path }

      expect(response).to have_http_status(:ok)
      expect(response.body).to include('Authorize the QUL CLI', 'qul on spec', CGI.escapeHTML(user.email), callback)
    end

    it 'leaves an Inertia consent for the callback with a full visit' do
      allow_cli(headers: inertia_headers)

      expect(response).to have_http_status(:conflict)
      expect(response.headers['X-Inertia-Location']).to start_with("#{callback}?code=")
    end

    it 'sends a denial to the callback with no code' do
      expect { post authorize_path, params: { decision: 'deny' } }.not_to change(CliAuthorizationCode, :count)

      expect(response).to redirect_to("#{callback}?error=access_denied&state=spec-state")
    end

    it 'sends a manual-mode denial home' do
      post manual_path, params: { decision: 'deny' }

      expect(response).to redirect_to('/')
    end

    it 'refuses a consent without a known decision, and issues no code' do
      [{}, { decision: '' }, { decision: 'yes' }, { decision: 'ALLOW' }].each do |params|
        expect { post authorize_path, params: }.not_to change(CliAuthorizationCode, :count)

        expect(response).to have_http_status(:bad_request), params.inspect
        expect(response.headers).not_to have_key('Location')
      end
    end

    it 'never leaves the site for a callback that is not a loopback address' do
      ['https://evil.test/callback', 'http://127.0.0.1:53682@evil.test/callback', 'http://localhost/callback',
       '',].each do |uri|
        path = "/cli/authorize?#{{ redirect_uri: uri, state: 'spec-state', **pkce }.to_query}"

        get path
        expect(response).to have_http_status(:bad_request)
        expect(inertia.props).to include(callback: nil, problems: [
          'redirect_uri must be http://127.0.0.1:<port>/callback or http://localhost:<port>/callback',
        ],)

        expect { allow_cli(path) }.not_to change(CliAuthorizationCode, :count)
        expect(response).to have_http_status(:bad_request)
        expect(response.headers).not_to have_key('Location')

        post path, params: { decision: 'deny' }
        expect(response).to have_http_status(:bad_request)
        expect(response.headers).not_to have_key('Location')
      end
    end

    it 'refuses a request without an S256 challenge' do
      get "/cli/authorize?#{{ redirect_uri: callback, state: 's', code_challenge: verifier }.to_query}"

      expect(response).to have_http_status(:bad_request)
      expect(inertia.props[:problems]).to contain_exactly(
        'code_challenge must be a base64url SHA-256 (43 characters)', 'code_challenge_method must be S256',
      )
    end

    it 'refuses a code beyond the hourly limit' do
      CliAuthorizationCode::HOURLY_LIMIT.times do
        CliAuthorizationCode.new(user:, redirect_uri: nil, **pkce).issue!
      end

      get authorize_path
      expect(response).to have_http_status(:too_many_requests)
      expect(inertia.props[:problems]).to eq(['You can authorize the CLI at most 30 times an hour. Try again later.'])

      expect { allow_cli }.not_to change(CliAuthorizationCode, :count)
      expect(response).to have_http_status(:too_many_requests)

      expect { post authorize_path, params: { decision: 'deny' } }.not_to change(CliAuthorizationCode, :count)
      expect(response).to redirect_to("#{callback}?error=access_denied&state=spec-state")
    end

    it 'refuses a code when a concurrent consent takes the hour\'s last one' do
      (CliAuthorizationCode::HOURLY_LIMIT - 1).times do
        CliAuthorizationCode.new(user:, redirect_uri: nil, **pkce).issue!
      end
      allow_any_instance_of(CliAuthorizationCode).to receive(:issue!).and_wrap_original do |issue|
        CliAuthorizationCode.create!(user:, redirect_uri: nil, code_digest: 'rival', expires_at: 5.minutes.from_now,
                                     **pkce,)
        issue.call
      end

      allow_cli
      expect(response).to have_http_status(:too_many_requests)
      expect(CliAuthorizationCode.where(user:).count).to eq(CliAuthorizationCode::HOURLY_LIMIT)
    end

    it 'refuses more than 10 consents a minute from one user' do
      10.times do
        allow_cli
        expect(response).to have_http_status(:found)
      end

      allow_cli
      expect(response).to have_http_status(:too_many_requests)
      expect(CliAuthorizationCode.where(user:).count).to eq(10)

      sign_in create_account
      allow_cli
      expect(response).to have_http_status(:found)
    end

    describe 'exchanging a code' do
      let!(:code) do
        allow_cli
        issued_code
      end

      it 'fails for a wrong verifier, which uses the code up' do
        exchange(code, code_verifier: SecureRandom.urlsafe_base64(48))
        expect_oauth_error(:bad_request, 'invalid_grant')

        exchange(code)
        expect_oauth_error(:bad_request, 'invalid_grant')
      end

      it 'fails when replayed' do
        exchange(code)
        expect(response).to have_http_status(:created)

        exchange(code)
        expect_oauth_error(:bad_request, 'invalid_grant')
        expect(CliToken.where(user:).count).to eq(1)
      end

      it 'fails after five minutes' do
        travel 5.minutes + 1.second do
          exchange(code)
        end

        expect_oauth_error(:bad_request, 'invalid_grant')
      end

      it 'fails for another redirect_uri' do
        exchange(code, redirect_uri: 'http://localhost:53682/callback')

        expect_oauth_error(:bad_request, 'invalid_grant')
      end

      it 'fails while the user is locked, and mints no token' do
        user.lock_access!(send_instructions: false)

        exchange(code)
        expect_oauth_error(:bad_request, 'invalid_grant')
        expect(CliToken.where(user:).count).to eq(0)
      end

      it 'keeps the code and its verifier out of the logs' do
        exchange(code)

        expect(request.filtered_parameters).to include('code' => '[FILTERED]', 'code_verifier' => '[FILTERED]',
                                                       'redirect_uri' => callback,)
      end

      it 'fails without a code' do
        exchange(nil)

        expect_oauth_error(:bad_request, 'invalid_grant')
      end

      it 'refuses a token beyond the active limit' do
        CliToken::ACTIVE_LIMIT.times { CliToken.issue!(user:, name: 'qul') }

        exchange(code)
        expect_oauth_error(:forbidden, 'token_limit')
        expect(CliToken.where(user:).count).to eq(CliToken::ACTIVE_LIMIT)
      end

      it 'refuses more than 10 exchanges a minute from one address' do
        10.times { exchange('unknown') }
        expect(response).to have_http_status(:bad_request)

        exchange(code)
        expect_oauth_error(:too_many_requests, 'slow_down')
      end
    end
  end

  describe 'the token endpoints' do
    let(:token) { CliToken.issue!(user:, name: 'qul').last }

    it 'answer 401 without a token, with an unknown one and with an expired one' do
      get '/api/cli/me'
      expect_oauth_error(:unauthorized, 'invalid_token')

      api(:get, '/api/cli/me', "#{token}x")
      expect_oauth_error(:unauthorized, 'invalid_token')

      api(:delete, '/api/cli/token', 'unknown')
      expect_oauth_error(:unauthorized, 'invalid_token')

      CliToken.where(user:).update_all(expires_at: 1.second.ago)
      api(:get, '/api/cli/me', token)
      expect_oauth_error(:unauthorized, 'invalid_token')
    end

    it 'answer 401 for the token of a locked user' do
      token
      user.lock_access!(send_instructions: false)

      api(:get, '/api/cli/me', token)
      expect_oauth_error(:unauthorized, 'invalid_token')
    end

    it 'set no cookie even for a request that sends a session cookie', download_mode: 'public' do
      sign_in user
      get '/cli/authorize'
      expect(cookies.to_hash).to be_present

      api(:get, '/api/cli/me', token)
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body['download_mode']).to eq('public')
    end
  end
end
