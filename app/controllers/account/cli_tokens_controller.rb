# frozen_string_literal: true

module Account
  # DELETE /profile/cli_tokens/:id (`account` page group): revokes one of the signed-in user's active
  # qul CLI tokens from the account settings page. Another user's token is a 404; one already revoked
  # or expired (a second tab, a double click) returns to the settings page with an alert.
  class CliTokensController < InertiaController
    before_action :require_sign_in

    def destroy
      token = CliToken.where(user: current_user).find(params.expect(:id))
      unless CliToken.active.exists?(token.id)
        return redirect_to account_settings_path, alert: 'That token was already revoked or expired.'
      end

      token.revoke!
      redirect_to account_settings_path, notice: "Revoked #{token.name}. The CLI that used it is signed out."
    end

    private

    # Sign-in is an old page, so an Inertia revoke leaves the app with a full visit, returning to the
    # settings page.
    def require_sign_in
      return if user_signed_in?

      sign_in_path = new_user_session_path(user_return_to: account_settings_path)
      request.inertia? ? inertia_location(sign_in_path) : redirect_to(sign_in_path)
    end
  end
end
