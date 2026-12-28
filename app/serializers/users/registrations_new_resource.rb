# frozen_string_literal: true

module Users
  # Props of the sign-up page (auth/SignUpPage): the password length Devise accepts, for the
  # field's hint and its minlength.
  class RegistrationsNewResource < ApplicationResource
    typelize password_min_length: :number, password_max_length: :number

    attributes :password_min_length, :password_max_length
  end
end
