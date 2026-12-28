# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Resend confirmation (/users/confirmation/new) and the confirmation link
# (/users/confirmation?confirmation_token=…): Users::ConfirmationsController.
RSpec.describe 'Account confirmation (/users/confirmation)', type: :request do
  include DownloadFiles

  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:xhr_headers) { inertia_headers.merge('X-Requested-With' => 'XMLHttpRequest') }
  let(:notice) { 'If your email address exists in our database, you will receive an email with instructions' }
  let(:unconfirmed) do
    create_account.tap { |user| user.update_columns(confirmed_at: nil) }
  end

  it 'renders the resend form on the server, not indexed' do
    SsrServer.with_ssr { get '/users/confirmation/new' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('auth/ResendConfirmationPage')
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Resend the confirmation email')
    expect(page.at('head meta[name="robots"]')['content']).to include('noindex')
  end

  it 'sends the link again and answers an unknown email the same way' do
    post '/users/confirmation', params: { user: { email: unconfirmed.email } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)
    expect(unconfirmed.reload.confirmation_token).to be_present

    post '/users/confirmation', params: { user: { email: 'nobody@example.test' } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)
  end

  it 'confirms the account of a valid link and goes to sign-in' do
    unconfirmed.send_confirmation_instructions
    get '/users/confirmation', params: { confirmation_token: unconfirmed.reload.confirmation_token }

    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include('successfully confirmed')
    expect(unconfirmed.reload).to be_confirmed
  end

  it 'sends a link that confirms nothing to the resend form with the reason' do
    get '/users/confirmation', params: { confirmation_token: 'not-a-token' }

    expect(response).to redirect_to('/users/confirmation/new')
    get '/users/confirmation/new', headers: inertia_headers
    expect(inertia.props[:errors]).to include('confirmation' => ['Confirmation token is invalid'])
  end
end
