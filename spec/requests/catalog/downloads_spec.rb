# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Both download URLs share one code path (Catalog::DownloadsController): the slug URL
# /resources/:type/:slug/download/:file_id and the old token URL /resources/:type/:token/download.
RSpec.describe 'File downloads', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  routes = {
    'the slug URL' => lambda { |file|
      resource = file.downloadable_resource
      "/resources/#{resource.resource_type}/#{resource.slug}/download/#{file.id}"
    },
    'the old token URL' => ->(file) { "/resources/#{file.downloadable_resource.resource_type}/#{file.token}/download" },
  }

  let(:resource) { create_download_resource }
  let(:file) { create_download_file(resource) }

  def resource_page(file)
    resource = file.downloadable_resource
    "/resources/#{resource.resource_type}/#{resource.slug}?download=#{file.id}"
  end

  def with_forgery_protection
    original = ActionController::Base.allow_forgery_protection
    ActionController::Base.allow_forgery_protection = true
    yield
  ensure
    ActionController::Base.allow_forgery_protection = original
  end

  def bearer(token)
    { 'Authorization' => "Bearer #{token}" }
  end

  def cli_token(user = create_account)
    CliToken.issue!(user:, name: 'spec').last
  end

  # The blob of the spec file has the checksum 'c3BlYw==', the MD5 written as hex below.
  def expect_file_headers(file)
    expect(response.headers).to include('X-QUL-File-MD5' => '73706563', 'X-QUL-File-Byte-Size' => '1',
                                        'X-QUL-File-Updated-At' => file.file.blob.created_at.utc.iso8601,)
  end

  # The INSERT, UPDATE and DELETE statements the block runs.
  def writes_during(&block)
    statements = []
    collect = ->(*, payload) { statements << payload[:sql] if payload[:sql].match?(/\A\s*(INSERT|UPDATE|DELETE)\b/i) }
    ActiveSupport::Notifications.subscribed(collect, 'sql.active_record', &block)
    statements
  end

  modes = ['sign_in', 'public']

  routes.each do |route, path_for|
    describe route do
      modes.each do |mode|
        describe "in #{mode} mode", download_mode: mode do
          # In sign-in mode an anonymous request goes to sign-in before the file is looked at.
          let(:anonymous_status) { mode == 'public' ? :not_found : :found }

          it 'gives 404 for an unpublished file, for everyone who may download' do
            file.update!(published: false)

            get path_for.call(file)
            expect(response).to have_http_status(anonymous_status)

            sign_in create_account(role: :admin)
            get path_for.call(file)
            expect(response).to have_http_status(:not_found)
            expect(file.reload.total_download_count).to eq(0)
          end

          it 'gives 404 for a file of an unpublished resource, for everyone who may download' do
            file
            resource.update!(published: false)

            get path_for.call(file)
            expect(response).to have_http_status(anonymous_status)

            sign_in create_account(role: :admin)
            get path_for.call(file)
            expect(response).to have_http_status(:not_found)
            expect(file.reload.total_download_count).to eq(0)
          end

          it 'gives 404 for a restricted resource, and sends an admin to the file' do
            restricted = create_download_file(create_download_resource(restricted: true))

            get path_for.call(restricted)
            expect(response).to have_http_status(anonymous_status)

            sign_in create_account
            get path_for.call(restricted)
            expect(response).to have_http_status(:not_found)
            expect(restricted.reload.total_download_count).to eq(0)

            sign_in create_account(role: :admin)
            get path_for.call(restricted)
            expect(response).to redirect_to(restricted.file.url)
            expect(restricted.reload.download_count).to eq(1)
          end

          it 'gives 404 for an unknown file' do
            get path_for.call(file).sub(file.token, SecureRandom.hex).sub(%r{/#{file.id}\z}, '/0')
            expect(response).to have_http_status(:not_found)
          end

          it 'marks every response noindex: the redirects and the 404' do
            unpublished = create_download_file(resource, published: false)

            get path_for.call(file)
            expect(response.headers['X-Robots-Tag']).to eq('noindex')

            sign_in create_account
            [file, unpublished].each do |target|
              get path_for.call(target)
              expect(response.headers['X-Robots-Tag']).to eq('noindex'), "#{response.status} #{request.path}"
            end
            expect(response).to have_http_status(:not_found)
          end

          it 'sends a signed-in user to the file and counts the per-user row, leaving the anonymous count' do
            file.update_columns(anonymous_download_count: 5)
            user = create_account
            sign_in user

            2.times do
              get path_for.call(file)
              expect(response).to redirect_to(file.file.url)
            end

            expect(file.user_downloads.where(user: user).sole.download_count).to eq(2)
            expect(file.reload.download_count).to eq(2)
            expect(file.anonymous_download_count).to eq(5)
            expect(file.total_download_count).to eq(7)
          end

          it 'counts nothing for a HEAD request' do
            sign_in create_account
            head path_for.call(file)

            expect(response).to have_http_status(:found)
            expect(file.reload.total_download_count).to eq(0)
            expect(file.user_downloads).to be_empty
          end

          it 'sends the user of a Bearer token to the file over a signed-in session, counting a GET only, ' \
             'recording the use and setting no cookie' do
            user = create_account
            record, token = CliToken.issue!(user:, name: 'spec')
            sign_in create_account

            with_forgery_protection { get path_for.call(file), headers: bearer(token) }
            expect(response).to redirect_to(file.file.url)
            expect(response.headers['Set-Cookie']).to be_blank
            expect_file_headers(file)
            expect(record.reload.last_used_at).to be_within(1.minute).of(Time.current)

            head path_for.call(file), headers: bearer(token)
            expect(response).to have_http_status(:found)
            expect_file_headers(file)

            expect(file.user_downloads.sole).to have_attributes(user_id: user.id, download_count: 1)
            expect(file.reload.download_count).to eq(1)
            expect(file.anonymous_download_count).to eq(0)
          end

          it 'answers an unknown, expired or revoked Bearer token with JSON 401, even over a signed-in session' do
            sign_in create_account(role: :admin)
            revoked_record, revoked_token = CliToken.issue!(user: create_account, name: 'spec')
            expired_record, expired_token = CliToken.issue!(user: create_account, name: 'spec')
            revoked_record.revoke!
            expired_record.update!(expires_at: 1.minute.ago)

            ["#{CliToken::PREFIX}#{SecureRandom.base58(40)}", revoked_token, expired_token].each do |token|
              get path_for.call(file), headers: bearer(token)
              expect(response).to have_http_status(:unauthorized)
              expect(response.media_type).to eq('application/json')
              expect(response.parsed_body).to include('error' => 'invalid_token', 'download_mode' => mode,
                                                      'authorize_url' => 'http://localhost/cli/authorize',)
              expect(response.headers['WWW-Authenticate']).to include('error="invalid_token"')
              expect(response.headers['Set-Cookie']).to be_blank
            end
            expect(file.reload.total_download_count).to eq(0)
          end

          it "gives 404 for a restricted resource to any token, an admin's too" do
            restricted = create_download_file(create_download_resource(restricted: true))

            [create_account, create_account(role: :admin)].each do |user|
              get path_for.call(restricted), headers: bearer(cli_token(user))
              expect(response).to have_http_status(:not_found)
            end
            expect(restricted.reload.total_download_count).to eq(0)
          end
        end
      end

      describe 'in sign-in mode', download_mode: 'sign_in' do
        it 'with the catalog group off, sends an anonymous request to sign-in and back to the download',
           page_groups: [] do
          user = create_account
          path = path_for.call(file)

          get path
          expect(response).to redirect_to("/users/sign_in?#{{ user_return_to: path }.to_query}")

          follow_redirect!
          post '/users/sign_in', params: { user: { email: user.email, password: DownloadFiles::PASSWORD } }
          expect(response).to redirect_to(path)

          follow_redirect!
          expect(response).to redirect_to(file.file.url)
          expect(file.user_downloads.where(user: user).sole.download_count).to eq(1)
        end

        it 'with the catalog group on, sends an anonymous request to sign-in, then to the resource page, ' \
           'where the download starts', page_groups: ['catalog'] do
          user = create_account

          get path_for.call(file)
          expect(response).to redirect_to("/users/sign_in?#{{ user_return_to: resource_page(file) }.to_query}")
          expect(file.reload.total_download_count).to eq(0)

          follow_redirect!
          expect(response).to have_http_status(:ok)
          post '/users/sign_in', params: { user: { email: user.email, password: DownloadFiles::PASSWORD } }
          expect(response).to redirect_to(resource_page(file))

          get path_for.call(file)
          expect(response).to redirect_to(file.file.url)
          expect(file.user_downloads.where(user: user).sole.download_count).to eq(1)
        end

        it 'counts nothing for an anonymous HEAD request' do
          head path_for.call(file)

          expect(response).to have_http_status(:found)
          expect(file.reload.total_download_count).to eq(0)
        end

        it 'answers an anonymous CLI request with JSON 401 and sign-in guidance, and still redirects a browser',
           page_groups: [] do
          path = path_for.call(file)

          get path, headers: { 'Accept' => 'text/html' }
          expect(response).to redirect_to("/users/sign_in?#{{ user_return_to: path }.to_query}")

          cli_headers = [{ 'Accept' => 'application/json' }, { 'X-QUL-Client' => 'qul' }]
          cli_headers.each do |headers|
            get path, headers: headers
            expect(response).to have_http_status(:unauthorized)
            expect(response.media_type).to eq('application/json')
            expect(response.parsed_body).to include('error' => 'sign_in_required', 'download_mode' => 'sign_in',
                                                    'authorize_url' => 'http://localhost/cli/authorize',)
            expect(response.parsed_body['error_description']).to include('qul auth login', 'QUL_TOKEN')
            expect(response.headers['Set-Cookie']).to be_blank
          end
          expect(file.reload.total_download_count).to eq(0)
        end
      end

      describe 'in public mode', download_mode: 'public' do
        it 'sends an anonymous GET to the file and adds exactly 1 to the anonymous count every time' do
          file.update_columns(download_count: 4)

          3.times do |i|
            get path_for.call(file)
            expect(response).to redirect_to(file.file.url)
            expect(file.reload.anonymous_download_count).to eq(i + 1)
          end
          expect(file.download_count).to eq(4)
          expect(file.total_download_count).to eq(7)
        end

        it 'adds 0 for an anonymous HEAD request' do
          head path_for.call(file)

          expect(response).to have_http_status(:found)
          expect(file.reload.anonymous_download_count).to eq(0)
        end

        it 'sets no cookie and writes nothing but the counter for an anonymous download' do
          path = path_for.call(file)
          user_downloads = UserDownload.count

          writes = with_forgery_protection do
            writes_during { get path, headers: { 'Accept' => 'text/html' } }
          end

          expect(response).to redirect_to(file.file.url)
          expect(response.headers['Set-Cookie']).to be_blank
          expect(writes.size).to eq(1)
          expect(writes.first).to match(/\AUPDATE "downloadable_files" SET "anonymous_download_count" = /)
          expect(UserDownload.count).to eq(user_downloads)
        end

        it 'sets no cookie for an anonymous visitor who already has a session from another page' do
          with_forgery_protection do
            get '/users/sign_in'
            expect(cookies.to_hash.keys).to include(Rails.application.config.session_options[:key])

            get path_for.call(file), headers: { 'Accept' => 'text/html' }
          end

          expect(response).to redirect_to(file.file.url)
          expect(response.headers['Set-Cookie']).to be_blank
          expect(file.reload.anonymous_download_count).to eq(1)
        end
      end
    end
  end

  describe 'route-independent rules' do
    let(:slug_path) { routes['the slug URL'].call(file) }

    modes.each do |mode|
      it "reads the Bearer scheme in any case and rejects a bare Bearer in #{mode} mode", download_mode: mode do
        sign_in create_account(role: :admin)

        ['Bearer', 'Bearer ', "bearer #{CliToken::PREFIX}#{SecureRandom.base58(40)}"].each do |header|
          get slug_path, headers: { 'Authorization' => header }
          expect(response).to have_http_status(:unauthorized)
          expect(response.parsed_body).to include('error' => 'invalid_token')
          expect(response.headers['Set-Cookie']).to be_blank
        end
        expect(file.reload.total_download_count).to eq(0)

        user = create_account
        get slug_path, headers: { 'Authorization' => "bEaReR #{cli_token(user)}" }
        expect(response).to redirect_to(file.file.url)
        expect(file.user_downloads.sole).to have_attributes(user_id: user.id, download_count: 1)

        get slug_path, headers: { 'Authorization' => "Bearer   #{cli_token(user)}" }
        expect(response).to redirect_to(file.file.url)
        expect(file.user_downloads.find_by(user:).download_count).to eq(2)

        get slug_path, headers: { 'Authorization' => "BearerFoo #{cli_token(user)}" }
        expect(response).to have_http_status(:found)
        expect(response.headers).not_to have_key('WWW-Authenticate')
        expect(file.user_downloads.find_by(user:).download_count).to eq(2)
      end
    end

    describe 'in public mode', download_mode: 'public' do
      it 'sends the MD5, size and UTC creation time of the blob, omitting a missing MD5' do
        get slug_path
        expect(response).to redirect_to(file.file.url)
        expect_file_headers(file)

        ['', nil].each do |checksum|
          file.file.blob.update_column(:checksum, checksum)
          get slug_path
          expect(response).to redirect_to(file.file.url)
          expect(response.headers).not_to have_key('X-QUL-File-MD5')
          expect(response.headers['X-QUL-File-Byte-Size']).to eq('1')
        end
      end

      it 'answers 429 past the rate limit: plain text to a browser, JSON to the CLI' do
        Catalog::DownloadsController::RATE_LIMIT.times { head slug_path }
        expect(response).to have_http_status(:found)

        get slug_path, headers: { 'Accept' => 'text/html' }
        expect(response).to have_http_status(:too_many_requests)
        expect(response.media_type).to eq('text/plain')
        expect(response.headers['Retry-After']).to eq('60')

        get slug_path, headers: { 'X-QUL-Client' => 'qul' }
        expect(response).to have_http_status(:too_many_requests)
        expect(response.parsed_body).to include('error' => 'slow_down')
        expect(file.reload.total_download_count).to eq(0)
      end

      it 'limits a signed-in user on their own, by session or token, and unknown tokens by address' do
        user = create_account
        token = cli_token(user)
        Catalog::DownloadsController::RATE_LIMIT.times { head slug_path, headers: bearer(token) }
        head slug_path, headers: bearer(token)
        expect(response).to have_http_status(:too_many_requests)

        head slug_path
        expect(response).to have_http_status(:found)
        head slug_path, headers: bearer(cli_token)
        expect(response).to have_http_status(:found)

        Catalog::DownloadsController::RATE_LIMIT.times { head slug_path, headers: bearer('qul_unknown') }
        expect(response).to have_http_status(:too_many_requests)

        sign_in user
        head slug_path
        expect(response).to have_http_status(:too_many_requests)
      end
    end
  end

  describe 'the slug URL' do
    it 'gives 404 for an unknown slug, a wrong type and a file of another resource' do
      other = create_download_file(create_download_resource)

      get "/resources/tafsir/no-such-resource-slug/download/#{file.id}"
      expect(response).to have_http_status(:not_found)

      get "/resources/translation/#{resource.slug}/download/#{file.id}"
      expect(response).to have_http_status(:not_found)

      get "/resources/tafsir/#{resource.slug}/download/#{other.id}"
      expect(response).to have_http_status(:not_found)
    end
  end

  describe 'robots.txt' do
    # Google's and Bing's matching: a rule is a path prefix in which `*` stands for any characters.
    def disallowed?(rules, path)
      rules.any? { |rule| path.match?(/\A#{Regexp.escape(rule).gsub('\*', '.*')}/) }
    end

    it 'disallows both download URLs for every user agent, and leaves the resource pages and agent discovery open' do
      get '/robots.txt'
      lines = response.body.lines.map(&:strip).reject { |line| line.empty? || line.start_with?('#') }
      group = lines.drop_while { |line| line != 'User-agent: *' }.drop(1)
        .take_while { |line| !line.start_with?('User-agent') }
      rules = group.filter_map { |line| line.delete_prefix('Disallow:').strip if line.start_with?('Disallow:') }

      expect(disallowed?(rules, "/resources/tafsir/#{file.token}/download")).to be(true)
      expect(disallowed?(rules, "/resources/tafsir/#{resource.slug}/download/#{file.id}")).to be(true)
      expect(disallowed?(rules, "/resources/tafsir/#{resource.slug}")).to be(false)
      expect(disallowed?(rules, '/resources/tafsir')).to be(false)
      ['/llms.txt', '/skill/SKILL.md', '/api/catalog/index.json', '/api/catalog/manifest.json'].each do |path|
        expect(disallowed?(rules, path)).to be(false), path
      end
    end
  end
end
