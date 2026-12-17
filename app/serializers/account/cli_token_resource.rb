# frozen_string_literal: true

module Account
  # An active qul CLI token on the account settings page (Account::Profile::CliTokenRow): its name,
  # its first characters and its dates. Null last_used_on means never used.
  class CliTokenResource < ApplicationResource
    typelize id: :number, name: :string, prefix: :string, created_on: :string,
             last_used_on: [:string, { nullable: true }], expires_on: :string
    attributes :id, :name, :prefix, :created_on, :last_used_on, :expires_on
  end
end
