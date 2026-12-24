# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# End-to-end HTTP contract for CLI sign-in (/cli/authorize, /api/cli/token, /api/cli/me):
# consent, PKCE exchange, token read/revocation, Inertia 429 rate-limit rendering, and page-group independence.
RSpec.describe 'CLI sign-in (/cli/authorize, /api/cli/token, /api/cli/me)', type: :request do
  include DownloadFiles
  include ActiveJob::TestHelper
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

  it 'signs a signed-out user in through Devise and back to consent, issues a code, and exchanges/revokes a token',
     page_groups: PageGroups::GROUPS do
    user
    clear_enqueued_jobs

    get authorize_path
    expect(response).to redirect_to('/users/sign_in')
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
      'user' => { 'name' => 'Spec Account' },
      'token' => include('name' => 'qul on spec', 'prefix' => token[0, 12], 'scopes' => ['read']),
      'download_mode' => 'sign_in',
    )
    expect(response.body).not_to include(user.email)

    api(:delete, '/api/cli/token', token)
    expect(response).to have_http_status(:no_content)

    api(:get, '/api/cli/me', token)
    expect_oauth_error(:unauthorized, 'invalid_token')
    expect(response.headers['WWW-Authenticate']).to start_with('Bearer')
    expect(enqueued_jobs).to be_empty
  end

  it 'routes /cli/authorize and /api/cli/* even with all page groups off', page_groups: [] do
    sign_in user

    get authorize_path
    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('cli/AuthorizePage')

    allow_cli
    exchange(issued_code)
    expect(response).to have_http_status(:created)
    api(:get, '/api/cli/me', response.parsed_body['access_token'])
    expect(response).to have_http_status(:ok)
  end

  it 'redirects an unauthenticated POST /cli/authorize to sign-in without burning rate limit' do
    11.times do
      allow_cli
      expect(response).to redirect_to('/users/sign_in')
    end

    sign_in user
    allow_cli
    expect(response).to have_http_status(:found)
  end

  describe 'a signed-in user' do
    before { sign_in user }

    it 'sees the consent rendered on the server' do
      SsrServer.with_ssr { get authorize_path }

      expect(response).to have_http_status(:ok)
      expect(response.body).to include('Authorize the QUL CLI', 'qul on spec', CGI.escapeHTML(user.email), callback)
    end

    it 'shows the code on the page in manual mode and exchanges without a redirect_uri' do
      get manual_path
      expect(inertia.props).to include(callback: nil, problems: [], code: nil, action: manual_path)

      allow_cli(manual_path, headers: inertia_headers)
      expect(response).to have_http_status(:ok)
      expect(inertia).to render_component('cli/AuthorizePage')
      expect(response.headers['Cache-Control']).to include('no-store')
      code = inertia.props[:code]
      expect(code).to match(/\A[A-Za-z0-9_-]{43}\z/)

      exchange(code, redirect_uri: nil)
      expect(response).to have_http_status(:created)
    end

    it 'leaves an Inertia consent for the callback with a full visit' do
      allow_cli(headers: inertia_headers)

      expect(response).to have_http_status(:conflict)
      expect(response.headers['X-Inertia-Location']).to start_with("#{callback}?code=")
    end

    it 'handles denials for callback and manual mode without issuing a code' do
      expect { post authorize_path, params: { decision: 'deny' } }.not_to change(CliAuthorizationCode, :count)
      expect(response).to redirect_to("#{callback}?error=access_denied&state=spec-state")

      post manual_path, params: { decision: 'deny' }
      expect(response).to redirect_to('/')
    end

    it 'refuses an unknown decision with 400 and no code' do
      expect { post authorize_path, params: { decision: 'yes' } }.not_to change(CliAuthorizationCode, :count)
      expect(response).to have_http_status(:bad_request)
      expect(response.headers).not_to have_key('Location')
    end

    it 'never leaves the site for invalid callback or PKCE parameters' do
      bad_callback = "/cli/authorize?#{{ redirect_uri: 'https://evil.test/callback', state: 's', **pkce }.to_query}"
      get bad_callback
      expect(response).to have_http_status(:bad_request)
      expect(inertia.props).to include(callback: nil, problems: [include('redirect_uri')])

      expect { allow_cli(bad_callback) }.not_to change(CliAuthorizationCode, :count)
      expect(response).to have_http_status(:bad_request)
      expect(response.headers).not_to have_key('Location')

      post bad_callback, params: { decision: 'deny' }
      expect(response).to have_http_status(:bad_request)
      expect(response.headers).not_to have_key('Location')

      allow_cli("#{manual_path}&client_name=qul%00")
      expect(response).to have_http_status(:bad_request)

      get "/cli/authorize?#{{ redirect_uri: callback, state: 's', code_challenge: verifier }.to_query}"
      expect(response).to have_http_status(:bad_request)
      expect(inertia.props[:problems]).to include(include('code_challenge'), include('code_challenge_method'))
    end

    it 'renders the Inertia consent page with 429 after 10 consents a minute from one user' do
      10.times do
        allow_cli
        expect(response).to have_http_status(:found)
      end

      allow_cli(headers: inertia_headers)
      expect(response).to have_http_status(:too_many_requests)
      expect(inertia).to render_component('cli/AuthorizePage')
      expect(inertia.props[:problems]).to include('Too many requests. Try again in a minute.')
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

      it 'returns invalid_grant for a bad verifier or missing code and filters secrets from logs' do
        exchange(nil)
        expect_oauth_error(:bad_request, 'invalid_grant')

        exchange(code, code_verifier: SecureRandom.urlsafe_base64(48))
        expect_oauth_error(:bad_request, 'invalid_grant')
        expect(request.filtered_parameters).to include('code' => '[FILTERED]', 'code_verifier' => '[FILTERED]',
                                                       'redirect_uri' => callback,)
      end

      it 'returns 403 token_limit beyond the active limit' do
        CliToken::ACTIVE_LIMIT.times { CliToken.issue!(user:, name: 'qul') }

        exchange(code)
        expect_oauth_error(:forbidden, 'token_limit')
        expect(CliToken.where(user:).count).to eq(CliToken::ACTIVE_LIMIT)
      end

      it 'returns 429 slow_down after 10 exchanges a minute from one address' do
        10.times { exchange('unknown') }
        expect(response).to have_http_status(:bad_request)

        exchange(code)
        expect_oauth_error(:too_many_requests, 'slow_down')
      end
    end
  end

  describe 'the token endpoints' do
    let(:token) { CliToken.issue!(user:, name: 'qul').last }

    it 'answer 401 without a token, with an unknown one, an expired one, or a locked user' do
      get '/api/cli/me'
      expect_oauth_error(:unauthorized, 'invalid_token')
      expect(response.parsed_body['download_mode']).to eq('sign_in')

      api(:delete, '/api/cli/token', 'unknown')
      expect_oauth_error(:unauthorized, 'invalid_token')

      token
      CliToken.where(user:).update_all(expires_at: 1.second.ago)
      api(:get, '/api/cli/me', token)
      expect_oauth_error(:unauthorized, 'invalid_token')

      fresh = CliToken.issue!(user:, name: 'qul').last
      user.lock_access!(send_instructions: false)
      api(:get, '/api/cli/me', fresh)
      expect_oauth_error(:unauthorized, 'invalid_token')
    end

    it 'set no cookie even for a request that sends a session cookie', download_mode: 'public' do
      sign_in user
      get '/cli/authorize'
      expect(cookies.to_hash).to be_present

      get '/api/cli/me'
      expect_oauth_error(:unauthorized, 'invalid_token')
      expect(response.parsed_body['download_mode']).to eq('public')

      api(:get, '/api/cli/me', token)
      expect(response).to have_http_status(:ok)
      expect(response.parsed_body['download_mode']).to eq('public')
    end
  end
end
