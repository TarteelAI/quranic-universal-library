# frozen_string_literal: true

module Cli
  # Props of the CLI consent page (Cli::AuthorizationsController), from the request's
  # CliAuthorizationCode: who asks, for which account, where the code goes (`callback`, null in manual
  # mode), the URL the decision is posted to, why the request is refused (`problems`) and, once a
  # manual-mode request is allowed, the code to paste (`code`).
  class AuthorizationsNewResource < ApplicationResource
    typelize client_name: :string, account: :string, callback: [:string, { nullable: true }], action: :string,
             problems: [:string, { multi: true }], code: [:string, { nullable: true }], ttl_minutes: :number

    attribute(:client_name) { |locals| locals[:authorization].client_label }
    attribute(:account) { |locals| locals[:authorization].user.email }
    attribute(:callback) do |locals|
      authorization = locals[:authorization]
      authorization.redirect_uri if !authorization.manual? && authorization.errors.none?
    end
    attribute(:action) { |locals| locals[:action] }
    attribute(:problems) { |locals| locals[:authorization].errors.full_messages }
    attribute(:code) { |locals| locals[:issued] }
    attribute(:ttl_minutes) { CliAuthorizationCode::TTL.in_minutes.to_i }
  end
end
