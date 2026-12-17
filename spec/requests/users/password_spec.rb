# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Forgot password (/users/password/new) and the reset form (/users/password/edit):
# Users::PasswordsController renders the Inertia pages, Devise sends the link and resets.
RSpec.describe 'Password reset (/users/password)', type: :request do
  include DownloadFiles

  let(:user) { create_account }
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:xhr_headers) { inertia_headers.merge('X-Requested-With' => 'XMLHttpRequest') }
  let(:new_password) { 'a-new-password-for-spec' }
  let(:notice) { 'If your email address exists in our database, you will receive a password recovery link' }

  def reset(token, password: new_password, headers: xhr_headers)
    patch '/users/password', params: { user: { reset_password_token: token, password: } }, headers:
  end

  it 'renders the request form on the server, not indexed' do
    SsrServer.with_ssr { get '/users/password/new' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('auth/ForgotPasswordPage')
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Forgot your password?')
    expect(page.at('head meta[name="robots"]')['content']).to include('noindex')
  end

  it 'sends the link to an account and answers an unknown email the same way' do
    post '/users/password', params: { user: { email: user.email } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)
    expect(user.reload.reset_password_sent_at).to be_present

    post '/users/password', params: { user: { email: 'nobody@example.test' } }, headers: xhr_headers
    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include(notice)
  end

  it 'renders the reset form with the token of the link' do
    SsrServer.with_ssr { get '/users/password/edit', params: { reset_password_token: 'the-token' } }

    expect(inertia).to render_component('auth/ResetPasswordPage')
    expect(inertia.props).to include(resetPasswordToken: 'the-token', passwordMinLength: Devise.password_length.min)
    expect(response.parsed_body.at('#app[data-server-rendered="true"] h1').text).to eq('Choose a new password')
  end

  it 'sends a visit without a token to sign-in' do
    get '/users/password/edit'

    expect(response).to redirect_to('/users/sign_in')
  end

  it 'saves the new password, signs the user in and leaves with a full visit' do
    reset(user.send_reset_password_instructions)

    expect(response).to have_http_status(:conflict)
    expect(response.headers['X-Inertia-Location']).to be_present
    expect(user.reload.valid_password?(new_password)).to be(true)
    get '/profile'
    expect(response).to have_http_status(:ok)
  end

  it 'sends a password that does not save back to the form with the token and the error' do
    token = user.send_reset_password_instructions
    reset(token, password: 'short')

    expect(response).to redirect_to("/users/password/edit?reset_password_token=#{token}")
    get '/users/password/edit', params: { reset_password_token: token }, headers: inertia_headers
    expect(inertia.props[:errors]).to include('password' => [include('Password is too short')])
    expect(user.reload.valid_password?(DownloadFiles::PASSWORD)).to be(true)
  end

  it 'says when the token is wrong' do
    reset('not-a-token', headers: {})

    get '/users/password/edit', params: { reset_password_token: 'not-a-token' }, headers: inertia_headers
    expect(inertia.props[:errors]).to include('reset_password_token' => ['Reset password token is invalid'])
  end
end
