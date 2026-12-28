# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

RSpec.describe 'Sign-in (/users/sign_in)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:user) { create_account }
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:xhr_headers) { inertia_headers.merge('X-Requested-With' => 'XMLHttpRequest') }

  def sign_in_with(password, headers: xhr_headers, email: user.email)
    post '/users/sign_in', params: { user: { email:, password:, remember_me: '0' } }, headers:
  end

  it 'renders the page on the server, not indexed' do
    SsrServer.with_ssr { get '/users/sign_in' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('auth/SignInPage')
    expect(inertia.props[:email]).to eq('')
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Welcome back')
    expect(page.at('head title').text).to eq('Sign in - QUL')
    expect(page.at('head meta[name="robots"]')['content']).to include('noindex')
  end

  it 'signs the user in and leaves with a full visit to the page sign-in was asked from' do
    get '/users/sign_in', params: { user_return_to: '/profile/edit' }
    sign_in_with(DownloadFiles::PASSWORD)

    expect(response).to have_http_status(:conflict)
    expect(URI(response.headers['X-Inertia-Location']).path).to eq('/profile/edit')
    get '/profile/edit'
    expect(response).to have_http_status(:ok)
  end

  ['https://elsewhere.example/steal', '//elsewhere.example/steal', '@elsewhere.example',
   '/\\elsewhere.example',].each do |return_to|
    it "ignores the return URL #{return_to.inspect} and signs the user in" do
      get '/users/sign_in', params: { user_return_to: return_to }
      sign_in_with(DownloadFiles::PASSWORD)

      expect(response).to have_http_status(:conflict)
      expect(response.headers['X-Inertia-Location']).not_to include('elsewhere.example')
    end
  end

  it 'sends a wrong password back to the form with the error, and signs nobody in' do
    sign_in_with('not-the-password')

    expect(response).to redirect_to('/users/sign_in')
    get '/users/sign_in', headers: inertia_headers
    expect(inertia.props[:errors]).to eq('email' => ['Invalid email or password.'])
    get '/profile'
    expect(response).to redirect_to('/users/sign_in?user_return_to=%2Fprofile')
  end

  it 'sends a wrong password back to the form when the sign-in URL has a query string' do
    post '/users/sign_in?locale=en', params: { user: { email: user.email, password: 'nope', remember_me: '0' } },
                                     headers: xhr_headers

    expect(response).to redirect_to('/users/sign_in')
  end

  it 'says why an unconfirmed account cannot sign in' do
    user.update_columns(confirmed_at: nil)
    sign_in_with(DownloadFiles::PASSWORD)

    expect(response).to redirect_to('/users/sign_in')
    get '/users/sign_in', headers: inertia_headers
    expect(inertia.props[:errors]).to eq('email' => ['You have to confirm your email address before continuing.'])
  end

  it 'renders the form again with a flash without Inertia' do
    sign_in_with('not-the-password', headers: {})

    expect(inertia).to render_component('auth/SignInPage')
    expect(flash.now[:alert] || flash[:alert]).to eq('Invalid email or password.')
  end

  it 'sends a signed-in user on' do
    sign_in user
    get '/users/sign_in'

    expect(response).to have_http_status(:redirect)
  end

  describe "the contributor tools' request-access modal" do
    it 'asks an anonymous visitor to sign in, in the shape the modal reads' do
      get '/user_projects/new', params: { resource_id: 1, modal: true }, headers: { 'Referer' => 'http://localhost/tools/mushaf_layouts' }

      expect(response).to have_http_status(:ok)
      expect(response.body).to include('id="title"')
      expect(response.body).to include('/users/sign_in?user_return_to=%2Ftools%2Fmushaf_layouts')
    end

    ['//localhost/tools', 'ftp://localhost/tools', 'javascript://localhost/tools'].each do |referer|
      it "asks to sign in without a return path for the Referer #{referer.inspect}" do
        get '/user_projects/new', params: { resource_id: 1, modal: true }, headers: { 'Referer' => referer }

        expect(response).to have_http_status(:ok)
        expect(response.body).not_to include('user_return_to=')
      end
    end
  end
end
