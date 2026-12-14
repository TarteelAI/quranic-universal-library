# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

RSpec.describe 'Raw docs Markdown (/docs/:key.md, Accept: text/markdown)', type: :request do
  include Devise::Test::IntegrationHelpers
  include DownloadFiles

  let(:markdown) { { 'Accept' => 'text/markdown' } }
  let(:html_page) { { 'Accept' => 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8' } }
  let(:inertia_visit) do
    { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version,
      'X-Requested-With' => 'XMLHttpRequest', }
  end
  let(:tag) { 'murattal' }

  def expect_markdown(key, negotiated: false)
    expect(response).to have_attributes(status: 200, media_type: 'text/markdown',
                                        body: DocsPageService::DOCS_DIR.join("#{key}.md").read,), key
    expect_markdown_headers(response.headers.to_h, negotiated: negotiated)
  end

  def expect_markdown_headers(headers, negotiated:)
    expect(headers).to include('etag' => be_present, 'access-control-allow-origin' => '*')
    expect(headers).not_to have_key('set-cookie')
    return expect_negotiated_headers(headers) if negotiated

    expect(headers).not_to have_key('vary')
    expect(headers['cache-control']).to include('public', 's-maxage=86400')
  end

  def expect_negotiated_headers(headers)
    expect(headers['vary']).to include('Accept')
    expect(headers['cache-control']).to include('private')
    expect(headers['cache-control']).not_to include('public', 's-maxage')
  end

  it 'serves every page of config/docs.yml as Markdown, at its .md URL and for Accept: text/markdown' do
    keys = DocsManifest.pages_in_order.map(&:slug)
    expect(keys).to include('api', 'tutorials', 'tutorial-recitation-end-to-end')

    keys.each do |key|
      get "/docs/#{key}.md"
      expect_markdown(key)
      etag = response.headers['ETag']

      get "/docs/#{key}", headers: markdown
      expect_markdown(key, negotiated: true)
      expect(response.headers['ETag']).to eq(etag)

      get "/docs/#{key}", headers: { 'Accept' => 'Text/Markdown' }
      expect_markdown(key, negotiated: true)

      get "/docs/#{key}.md", headers: { 'If-None-Match' => etag }
      expect(response).to have_http_status(:not_modified), key
      expect(response.headers['Set-Cookie']).to be_nil
    end
  end

  it 'answers HEAD with the headers and no body' do
    head '/docs/tutorials.md'

    expect(response).to have_http_status(:ok)
    expect(response.media_type).to eq('text/markdown')
    expect(response.body).to be_empty
  end

  # Forgery protection is off in test; on, a controller could add an XSRF cookie, which Inertia
  # writes for a page or XHR request that has none.
  it 'writes no cookie for a visitor with a session, signed in or not' do
    forgery_protection = ActionController::Base.allow_forgery_protection
    ActionController::Base.allow_forgery_protection = true
    get '/docs/tutorials.md', headers: html_page
    expect_markdown('tutorials')
    get '/docs/tutorials.md', xhr: true
    expect_markdown('tutorials')

    get '/users/sign_in', params: { user_return_to: '/resources' }
    expect(cookies['_quran_com-community_session']).to be_present

    get '/docs/tutorials.md'
    expect_markdown('tutorials')
    get '/docs/tutorials', headers: markdown
    expect_markdown('tutorials', negotiated: true)

    sign_in create_account
    get '/docs/tutorials.md'
    expect_markdown('tutorials')
  ensure
    ActionController::Base.allow_forgery_protection = forgery_protection
  end

  # A remembered visitor whose session has gone would be signed in again (and the sign-in
  # recorded) by anything that asks Warden for the user.
  it 'does not sign in a remembered visitor' do
    user = create_account
    post '/users/sign_in',
         params: { user: { email: user.email, password: DownloadFiles::PASSWORD, remember_me: '1' } }
    expect(cookies['remember_user_token']).to be_present
    cookies.delete('_quran_com-community_session')
    signed_in = user.reload.sign_in_count

    get '/docs/tutorials.md'

    expect_markdown('tutorials')
    expect(user.reload.sign_in_count).to eq(signed_in)
  end

  it 'is a 404 for an unknown key, README, and a path out of the docs folder' do
    ['/docs/no-such-page.md', '/docs/%2E%2E%2Fdocs.md', '/docs/..%2F..%2Fconfig%2Fdocs.md',
     '/docs/README.md', '/docs/readme.md',].each do |path|
      get path

      expect(response).to have_http_status(:not_found), path
      expect(response.headers['Set-Cookie']).to be_nil
    end

    ['/docs/no-such-page', '/docs/%2E%2E%2Fdocs', '/docs/readme'].each do |path|
      get path, headers: markdown

      expect(response).to have_http_status(:not_found), path
      expect(controller).not_to be_a(Content::DocsMarkdownController)
    end
  end

  it 'reads q=0 in Accept as refusing that type' do
    get '/docs/tutorials', headers: { 'Accept' => 'text/markdown, text/html;q=0' }
    expect_markdown('tutorials', negotiated: true)

    get '/docs/tutorials', headers: { 'Accept' => 'text/markdown; q=0.5, text/html; q=0.0' }
    expect_markdown('tutorials', negotiated: true)

    get '/docs/tutorials', headers: { 'Accept' => 'text/markdown;q=0' }
    expect(controller).not_to be_a(Content::DocsMarkdownController)

    get '/docs/tutorials', headers: { 'Accept' => 'text/markdown;q=0, text/plain' }
    expect(controller).not_to be_a(Content::DocsMarkdownController)
  end

  shared_examples 'docs routing fall-through' do
    it 'serves Markdown and keeps every other answer of /docs/:key' do
      page = PageGroups.enabled?(:content) ? Content::DocsController : CommunityController

      get '/docs/tutorials.md'
      expect_markdown('tutorials')

      get '/docs/tutorials', headers: markdown
      expect_markdown('tutorials', negotiated: true)

      get '/docs/tutorials', headers: html_page
      expect(controller).to be_a(page)
      expect(response.media_type).to eq('text/html')

      get '/docs/tutorials', headers: { 'Accept' => 'text/markdown, text/html' }
      expect(controller).to be_a(page)

      get '/docs/tutorials', headers: { 'Accept' => 'text/markdown, TEXT/HTML' }
      expect(controller).not_to be_a(Content::DocsMarkdownController)
      expect(response.media_type).to eq('text/html')

      get '/docs/tutorials', headers: inertia_visit
      expect(controller).to be_a(page)

      get '/docs/tutorials', xhr: true
      expect(controller).to be_a(CommunityController)
      expect(response.body).not_to include('<html')

      get '/docs/tutorials', headers: { 'Accept' => 'text/markdown', 'X-Requested-With' => 'XMLHttpRequest' }
      expect(controller).to be_a(CommunityController)

      get "/docs/#{tag}", headers: { 'Accept' => '*/*' }
      expect(controller).to be_a(CommunityController)
      expect(response.parsed_body.at('#body')).to be_present

      get "/docs/#{tag}", headers: markdown
      expect(controller).to be_a(CommunityController)

      get '/docs/timestamp', headers: html_page
      expect(controller).to be_a(CommunityController)
      expect(response.body).to include('Audio Timestamping tools')

      get '/docs/timestamp', headers: markdown
      expect(controller).to be_a(CommunityController)
    end
  end

  describe 'with the content page group on', page_groups: ['content'] do
    include_examples 'docs routing fall-through'

    it 'answers an Inertia visit with the new page' do
      get '/docs/tutorials', headers: inertia_visit

      expect(response.parsed_body).to include('component' => 'content/DocsPage')
    end
  end

  describe 'with the content page group off', page_groups: [] do
    include_examples 'docs routing fall-through'
  end
end
