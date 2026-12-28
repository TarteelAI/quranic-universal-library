# frozen_string_literal: true

class Users::RegistrationsController < Devise::RegistrationsController
  before_action :configure_sign_up_params, only: [:create] # rubocop:disable Rails/LexicallyScopedActionFilter

  # The account settings page (/profile/edit) edits the account; Devise's own form is gone.
  def edit
    redirect_to account_settings_path
  end

  def update
    redirect_to account_settings_path, status: :see_other
  end

  # Devise's DELETE /users would delete the account without a confirmation. Accounts are deleted
  # from the account settings, which ask for the email again (Account::Deletion).
  def destroy
    redirect_to account_settings_path, status: :see_other
  end

  def after_inactive_sign_up_path_for(_resource_name)
    new_user_session_path
  end

  protected

  def configure_sign_up_params
    devise_parameter_sanitizer.permit(
      :sign_up, keys: [
        :password,
        :add_to_mailing_list,
        :email,
        :first_name,
        :last_name,
        :email,
      ],
    )
  end
end
