# frozen_string_literal: true

module Users
  # Forgot password and the reset form. Devise is paranoid (config.paranoid): a request always goes
  # to sign-in with the same notice, whether or not the email has an account.
  class PasswordsController < Devise::PasswordsController
    include InertiaPages

    TOKEN_KEY = :reset_password_token

    skip_before_action :assert_reset_token_passed
    before_action :keep_token_out_of_url, only: :edit

    def new
      render_inertia 'auth/ForgotPasswordPage', meta: page_meta(title: 'Forgot your password? - QUL',
                                                                robots: 'noindex',)
    end

    def edit
      render_inertia 'auth/ResetPasswordPage',
                     locals: { password_min_length: Devise.password_length.min,
                               password_max_length: Devise.password_length.max, },
                     meta: page_meta(title: 'Choose a new password - QUL', robots: 'noindex')
    end

    def update
      super do |user|
        return redirect_to edit_user_password_path, inertia: { errors: user.errors.to_hash(true) } if user.errors.any?

        session.delete(TOKEN_KEY)
      end
    end

    protected

    # A reset signs the user in, so an Inertia request leaves with a full visit, as sign-in does.
    def respond_with(*, location: nil, **)
      return redirect_to(location, inertia: { full_page: true }) if action_name == 'update' && request.inertia?

      super
    end

    # The token of the email link goes into the session and the page is served from a URL without
    # it, so it never reaches analytics, error reports, page props, the Referer or redirect logs.
    def keep_token_out_of_url
      if params[:reset_password_token].present?
        session[TOKEN_KEY] = params[:reset_password_token].to_s
        redirect_to edit_user_password_path
      elsif session[TOKEN_KEY].blank?
        set_flash_message(:alert, :no_token)
        redirect_to new_user_session_path
      end
    end

    # The form sends no token; it is read from the session. A tab opened before the token moved to
    # the session still sends it in the form.
    def resource_params
      return super unless action_name == 'update'

      super.merge(reset_password_token: session[TOKEN_KEY].presence || super[:reset_password_token])
    end
  end
end
