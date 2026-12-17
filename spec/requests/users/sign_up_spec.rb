# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Sign-up (/users/sign_up): Users::RegistrationsController renders the Inertia page; Devise
# creates the account, which waits for its email confirmation, and sends the visitor to sign-in.
RSpec.describe 'Sign-up (/users/sign_up)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:xhr_headers) { inertia_headers.merge('X-Requested-With' => 'XMLHttpRequest') }
  let(:email) { "spec-#{SecureRandom.hex(4)}@example.test" }

  def sign_up(headers: xhr_headers, **fields)
    user = { first_name: 'Amina', last_name: 'Yusuf', email:, password: DownloadFiles::PASSWORD,
             add_to_mailing_list: '0', }.merge(fields)
    post '/users', params: { user: }, headers:
  end

  it 'renders the page on the server with the password length' do
    SsrServer.with_ssr { get '/users/sign_up' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('auth/SignUpPage')
    expect(inertia.props).to include(passwordMinLength: Devise.password_length.min,
                                     passwordMaxLength: Devise.password_length.max,)
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Create your account')
    expect(page.at('head title').text).to eq('Create an account - QUL')
  end

  it 'creates an unconfirmed account, sends the confirmation email and goes to sign-in with the notice' do
    expect { sign_up(add_to_mailing_list: '1') }.to change(User, :count).by(1)

    expect(response).to redirect_to('/users/sign_in')
    expect(flash[:notice]).to include('confirmation link')
    user = User.find_by!(email:)
    expect(user).to have_attributes(first_name: 'Amina', last_name: 'Yusuf', add_to_mailing_list: true,
                                    confirmed_at: nil,)
    expect(user.confirmation_sent_at).to be_present
    get '/profile'
    expect(response).to redirect_to('/users/sign_in?user_return_to=%2Fprofile')
  end

  it 'sends an account that does not save back to the form with the errors per field' do
    create_account.update_columns(email:)

    expect { sign_up(password: 'short', first_name: '') }.not_to change(User, :count)
    expect(response).to redirect_to('/users/sign_up')
    get '/users/sign_up', headers: inertia_headers
    expect(inertia.props[:errors]).to include(
      'email' => ['Email has already been taken'],
      'first_name' => include("First name can't be blank"),
      'password' => [include('Password is too short')],
    )
  end

  it 'sends the errors back the same way without Inertia' do
    sign_up(headers: {}, email: 'not-an-email')

    expect(response).to redirect_to('/users/sign_up')
    get '/users/sign_up', headers: inertia_headers
    expect(inertia.props[:errors]).to include('email' => ['Email is invalid'])
  end

  it 'sends a signed-in user on' do
    sign_in create_account
    get '/users/sign_up'

    expect(response).to have_http_status(:redirect)
  end
end
