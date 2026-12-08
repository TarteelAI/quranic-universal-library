# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The qul CLI tokens on the account settings page (/profile/edit, `account` page group) and their
# revoke (DELETE /profile/cli_tokens/:id, Account::CliTokensController).
RSpec.describe 'CLI tokens on the account settings page', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers
  include ActiveSupport::Testing::TimeHelpers

  let(:user) { create_account }
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }

  def me(token)
    get '/api/cli/me', headers: { 'Authorization' => "Bearer #{token}" }
    response.status
  end

  describe 'with the account page group on', page_groups: ['account'] do
    it "lists the user's active tokens, newest first, by name, prefix and dates only" do
      travel_to(Time.zone.local(2026, 12, 1, 9)) { CliToken.issue!(user:, name: 'qul CLI on ci') }
      laptop, laptop_token = CliToken.issue!(user:, name: 'qul CLI on laptop')
      CliToken.authenticate(laptop_token)
      CliToken.issue!(user:, name: 'Revoked').first.revoke!
      travel_to(2.years.ago) { CliToken.issue!(user:, name: 'Expired') }
      CliToken.issue!(user: create_account, name: 'Someone else')
      sign_in user

      get '/profile/edit'

      expect(inertia).to render_component('account/SettingsPage')
      tokens = inertia.props[:cliTokens].map(&:symbolize_keys)
      expect(tokens.pluck(:name)).to eq(['qul CLI on laptop', 'qul CLI on ci'])
      expect(tokens.first).to eq(
        id: laptop.id, name: 'qul CLI on laptop', prefix: laptop.token_prefix,
        createdOn: Time.current.strftime('%-d %B %Y'), lastUsedOn: Time.current.strftime('%-d %B %Y'),
        expiresOn: 1.year.from_now.strftime('%-d %B %Y'),
      )
      expect(tokens.last).to include(createdOn: '1 December 2026', lastUsedOn: nil)
      expect(response.body).not_to include(laptop.token_digest, laptop_token)
    end

    it "revokes the user's own token, which the CLI can then no longer use" do
      token, plaintext = CliToken.issue!(user:, name: 'qul CLI on laptop')
      expect(me(plaintext)).to eq(200)
      sign_in user

      delete "/profile/cli_tokens/#{token.id}", headers: inertia_headers

      expect(response).to redirect_to('/profile/edit')
      expect(response).to have_http_status(:see_other)
      expect(flash[:notice]).to eq('Revoked qul CLI on laptop. The CLI that used it is signed out.')
      expect(token.reload.revoked_at).to be_present
      expect(me(plaintext)).to eq(401)
    end

    it "is a 404 for another user's token, which stays active" do
      other, other_plaintext = CliToken.issue!(user: create_account, name: 'Someone else')
      sign_in user

      delete "/profile/cli_tokens/#{other.id}", headers: inertia_headers

      expect(response).to have_http_status(:not_found)
      expect(other.reload.revoked_at).to be_nil
      expect(me(other_plaintext)).to eq(200)
    end

    it 'returns to the settings page with an alert for a token already revoked or expired' do
      revoked = CliToken.issue!(user:, name: 'Revoked').first.tap(&:revoke!)
      expired = travel_to(2.years.ago) { CliToken.issue!(user:, name: 'Expired').first }
      sign_in user

      [revoked, expired].each do |token|
        expect { delete "/profile/cli_tokens/#{token.id}", headers: inertia_headers }
          .not_to(change { token.reload.revoked_at })
        expect(response).to redirect_to('/profile/edit')
        expect(flash[:alert]).to eq('That token was already revoked or expired.')
      end
      expect(expired.reload.revoked_at).to be_nil
    end

    it 'revokes a token once when it is revoked twice' do
      token = CliToken.issue!(user:, name: 'qul CLI on laptop').first
      sign_in user

      delete "/profile/cli_tokens/#{token.id}", headers: inertia_headers
      expect(flash[:notice]).to eq('Revoked qul CLI on laptop. The CLI that used it is signed out.')
      revoked_at = token.reload.revoked_at

      delete "/profile/cli_tokens/#{token.id}", headers: inertia_headers
      expect(response).to redirect_to('/profile/edit')
      expect(flash[:alert]).to eq('That token was already revoked or expired.')
      expect(token.reload.revoked_at).to eq(revoked_at)
    end

    it 'sends an anonymous visitor to sign in, returning to settings, and revokes nothing' do
      token = CliToken.issue!(user:, name: 'qul CLI on laptop').first
      sign_in_path = '/users/sign_in?user_return_to=%2Fprofile%2Fedit'

      delete "/profile/cli_tokens/#{token.id}", headers: inertia_headers
      expect(response).to have_http_status(:conflict)
      expect(response.headers['X-Inertia-Location']).to eq(sign_in_path)

      delete "/profile/cli_tokens/#{token.id}"
      expect(response).to redirect_to(sign_in_path)

      expect(token.reload.revoked_at).to be_nil
    end
  end

  describe 'with the account page group off', page_groups: ['catalog'] do
    it 'has no revoke route, and leaves /profile/edit to the old controller' do
      token = CliToken.issue!(user:, name: 'qul CLI on laptop').first
      sign_in user

      get '/profile/edit'
      expect(controller).to be_a(ProfilesController)
      expect(response.body).not_to include('data-page', 'qul CLI on laptop')

      delete "/profile/cli_tokens/#{token.id}"
      expect(response).to have_http_status(:not_found)
      expect(token.reload.revoked_at).to be_nil
    end
  end
end
