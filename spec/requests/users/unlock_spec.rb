# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Unlock instructions (/users/unlock/new) and the unlock link (/users/unlock?unlock_token=…):
# Users::UnlocksController.
RSpec.describe 'Account unlock (/users/unlock)', type: :request do
  include DownloadFiles

  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:xhr_headers) { inertia_headers.merge('X-Requested-With' => 'XMLHttpRequest') }
  let(:notice) { 'If your account exists, you will receive an email with instructions for how to unlock it' }
  let(:locked) { create_account.tap(&:lock_access!) }

  it 'renders the form on the server, not indexed' do
    SsrServer.with_ssr { get '/users/unlock/new' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('auth/UnlockPage')
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Unlock your account')
    expect(page.at('head meta[name="robots"]')['content']).to include('noindex')
  end

  it 'sends the link and answers an unknown email the same way' do
    post '/users/unlock', params: { user: { email: locked.email } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)

    post '/users/unlock', params: { user: { email: 'nobody@example.test' } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)
  end

  it 'unlocks the account of a valid link and goes to sign-in' do
    token = locked.send_unlock_instructions
    get '/users/unlock', params: { unlock_token: token }

    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include('unlocked')
    expect(locked.reload.access_locked?).to be(false)
  end

  it 'sends a link that unlocks nothing to the form with the reason' do
    get '/users/unlock', params: { unlock_token: 'not-a-token' }

    expect(response).to redirect_to('/users/unlock/new')
    get '/users/unlock/new', headers: inertia_headers
    expect(inertia.props[:errors]).to include('unlock' => ['Unlock token is invalid'])
  end
end
