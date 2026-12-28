# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The CLI tokens table on a user's CMS page (app/admin/user.rb).
RSpec.describe "A user's CLI tokens in the CMS (/cms/users/:id)", type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:user) { create_account }
  let!(:token) { CliToken.issue!(user:, name: 'qul').first }

  def statuses
    get "/cms/users/#{user.id}"
    response.parsed_body.css('#cli_tokens .status_tag').map { |tag| tag.text.downcase }
  end

  it 'lists the tokens with their status, and lets a super admin revoke one' do
    CliToken.issue!(user:, name: 'qul').first.update_columns(expires_at: 1.day.ago)
    other = CliToken.issue!(user:, name: 'qul').first
    sign_in create_account(role: :super_admin)

    expect(statuses).to eq(['active', 'expired', 'active'])

    put "/cms/users/#{user.id}/revoke_cli_token", params: { token_id: token.id }
    expect(response).to redirect_to("/cms/users/#{user.id}")
    expect(token.reload.revoked_at).to be_present
    expect(other.reload.revoked_at).to be_nil
    expect(statuses).to eq(['active', 'expired', 'revoked'])
  end

  it "does not revoke another user's token from this user's page" do
    other = CliToken.issue!(user: create_account, name: 'qul').first
    sign_in create_account(role: :super_admin)

    put "/cms/users/#{user.id}/revoke_cli_token", params: { token_id: other.id }
    expect(other.reload.revoked_at).to be_nil
  end

  it 'refuses every other role, and shows them no table on their own page' do
    [:admin, :moderator, :normal_user].each do |role|
      account = create_account(role:)
      CliToken.issue!(user: account, name: 'qul')
      sign_in account

      get "/cms/users/#{account.id}"
      expect(response).to have_http_status(:ok)
      expect(response.body).not_to include('id="cli_tokens"')

      put "/cms/users/#{user.id}/revoke_cli_token", params: { token_id: token.id }
      expect(token.reload.revoked_at).to be_nil
    end
  end
end
