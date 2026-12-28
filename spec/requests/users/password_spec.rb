# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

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

  # The token of the email link moves to the session; the URL, the props and the redirects never hold it.
  def open_link(token)
    get '/users/password/edit', params: { reset_password_token: token }
    expect(response).to redirect_to('/users/password/edit')
  end

  it 'moves the token of the link to the session and renders the reset form without it' do
    open_link('the-token')
    SsrServer.with_ssr { get '/users/password/edit' }

    expect(inertia).to render_component('auth/ResetPasswordPage')
    expect(inertia.props).to include(passwordMinLength: Devise.password_length.min)
    expect(inertia.props).not_to have_key(:resetPasswordToken)
    expect(response.body).not_to include('the-token')
    expect(response.parsed_body.at('#app[data-server-rendered="true"] h1').text).to eq('Choose a new password')
  end

  it 'sends a visit without a token to sign-in' do
    get '/users/password/edit'

    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:alert]).to be_present
  end

  it 'saves the new password, signs the user in, forgets the token and leaves with a full visit' do
    open_link(user.send_reset_password_instructions)
    patch '/users/password', params: { user: { password: new_password } }, headers: xhr_headers

    expect(response).to have_http_status(:conflict)
    expect(response.headers['X-Inertia-Location']).to be_present
    expect(user.reload.valid_password?(new_password)).to be(true)
    expect(session[:reset_password_token]).to be_nil
    get '/profile'
    expect(response).to have_http_status(:ok)
  end

  it 'still accepts the token in the form, from a tab opened before it moved to the session' do
    reset(user.send_reset_password_instructions)

    expect(response).to have_http_status(:conflict)
    expect(user.reload.valid_password?(new_password)).to be(true)
  end

  it 'sends a password that does not save back to the form with the error and no token in the URL' do
    token = user.send_reset_password_instructions
    open_link(token)
    patch '/users/password', params: { user: { password: 'short' } }, headers: xhr_headers

    expect(response).to redirect_to('/users/password/edit')
    get '/users/password/edit', headers: inertia_headers
    expect(inertia.props[:errors]).to include('password' => [include('Password is too short')])
    expect(response.body).not_to include(token)
    expect(user.reload.valid_password?(DownloadFiles::PASSWORD)).to be(true)
  end

  it 'says when the token is wrong' do
    open_link('not-a-token')
    patch '/users/password', params: { user: { password: new_password } }

    expect(response).to redirect_to('/users/password/edit')
    get '/users/password/edit', headers: inertia_headers
    expect(inertia.props[:errors]).to include('reset_password_token' => ['Reset password token is invalid'])
  end
end
