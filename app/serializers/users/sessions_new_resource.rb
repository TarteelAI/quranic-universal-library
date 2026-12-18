# frozen_string_literal: true

module Users
  class SessionsNewResource < ApplicationResource
    typelize email: :string
    attributes :email
  end
end
