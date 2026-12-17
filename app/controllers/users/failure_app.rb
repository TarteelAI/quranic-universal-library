# frozen_string_literal: true

module Users
  # Devise's failure app, for the Inertia sign-in page. A failed sign-in from the page (a wrong
  # email or password, an unconfirmed or locked account) goes back to the form with the message
  # as the `email` error (`errors` prop), so the form keeps what was typed. Other Inertia requests
  # are XHR, which Devise would answer with HTTP auth; they get Devise's redirect instead. Without
  # Inertia, Devise renders the form again with the message as a flash.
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

    # Warden hands the failure app a rewritten request; the path it failed on is attempted_path.
    # Only the sign-in POST can fail on that path.
    def sign_in_attempt?
      attempted_path == Rails.application.routes.url_helpers.user_session_path
    end
  end
end
