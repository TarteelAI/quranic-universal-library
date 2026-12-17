# frozen_string_literal: true

module Users
  # Props of the sign-in page (Users::SessionsController#new): the email the form starts with.
  class SessionsNewResource < ApplicationResource
    typelize email: :string
    attributes :email
  end
end
