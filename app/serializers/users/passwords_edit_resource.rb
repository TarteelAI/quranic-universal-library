# frozen_string_literal: true

module Users
  # The reset token is not a prop: it stays in the session (Users::PasswordsController).
  class PasswordsEditResource < ApplicationResource
    typelize password_min_length: :number, password_max_length: :number
    attributes :password_min_length, :password_max_length
  end
end
