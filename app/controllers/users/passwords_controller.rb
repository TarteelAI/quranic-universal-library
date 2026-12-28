# frozen_string_literal: true

module Users
  # Forgot password (/users/password/new) and the reset form the email links to
  # (/users/password/edit?reset_password_token=…), as Inertia pages. Devise is paranoid here: the
  # request always goes to sign-in with the same notice, whether or not the email has an account.
  class PasswordsController < Devise::PasswordsController
    include InertiaPages

    def new
      render_inertia 'auth/ForgotPasswordPage', meta: page_meta(title: 'Forgot your password? - QUL',
                                                                robots: 'noindex',)
    end

    def edit
      render_inertia 'auth/ResetPasswordPage',
                     locals: { reset_password_token: params[:reset_password_token].to_s,
                               password_min_length: Devise.password_length.min,
                               password_max_length: Devise.password_length.max, },
                     meta: page_meta(title: 'Choose a new password - QUL', robots: 'noindex')
    end

    # A reset that does not save goes back to the form with its errors (the `errors` prop),
    # keeping the token.
    def update
      super do |user|
        next if user.errors.empty?

        return redirect_to edit_user_password_path(reset_password_token: resource_params[:reset_password_token]),
                           inertia: { errors: user.errors.to_hash(true) }
      end
    end

    protected

    # A reset signs the user in, so an Inertia request leaves with a full visit, as sign-in does.
    def respond_with(*, location: nil, **)
      return redirect_to(location, inertia: { full_page: true }) if action_name == 'update' && request.inertia?

      super
    end
  end
end
