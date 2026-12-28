# frozen_string_literal: true

module Users
  class RegistrationsNewResource < ApplicationResource
    typelize password_min_length: :number, password_max_length: :number

    attributes :password_min_length, :password_max_length
  end
end
