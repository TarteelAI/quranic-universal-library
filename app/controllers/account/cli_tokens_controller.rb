# frozen_string_literal: true

module Account
  # DELETE /profile/cli_tokens/:id (`account` page group): revokes one of the signed-in user's active
  # qul CLI tokens from the account settings page. Another user's token, or one already revoked or
  # expired, is a 404.
  class CliTokensController < InertiaController
    before_action :authenticate_user!

    def destroy
      token = CliToken.active.where(user: current_user).find(params.expect(:id))
      token.revoke!
      redirect_to account_settings_path, notice: "Revoked #{token.name}. The CLI that used it is signed out."
    end
  end
end
