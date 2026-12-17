# frozen_string_literal: true

module Users
  # Props of the reset form (auth/ResetPasswordPage): the token from the email link and the
  # password length Devise accepts.
  class PasswordsEditResource < ApplicationResource
    typelize reset_password_token: :string, password_min_length: :number, password_max_length: :number
    attributes :reset_password_token, :password_min_length, :password_max_length
  end
end
