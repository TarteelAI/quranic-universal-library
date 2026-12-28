# frozen_string_literal: true

module Users
  # A failed Inertia sign-in goes back to the form with the message as the `email` error, so the
  # form keeps what was typed. Other Inertia requests are XHR, which Devise would answer with HTTP
  # auth; they get Devise's redirect instead.
  class FailureApp < Devise::FailureApp
    def respond
      return super unless request.inertia? && sign_in_attempt?

      session[:inertia_errors] = { email: [i18n_message(:invalid)] }
      redirect_to Rails.application.routes.url_helpers.new_user_session_path
    end

    protected

    def http_auth?
      request.inertia? ? false : super
    end

    private

    # attempted_path is the failed request's path with its query string.
    def sign_in_attempt?
      attempted_path.to_s.split('?').first == Rails.application.routes.url_helpers.user_session_path
    end
  end
end
