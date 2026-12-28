# frozen_string_literal: true

module Users
  # Resend confirmation (/users/confirmation/new) as an Inertia page, and the link of the
  # confirmation email (/users/confirmation?confirmation_token=…). Devise is paranoid here: a
  # request goes to sign-in with the same notice whether or not the email has an account.
  class ConfirmationsController < Devise::ConfirmationsController
    include InertiaPages

    # A link that confirms nothing (a wrong token, an account already confirmed) goes to the
    # resend form with the reason as the `confirmation` error, instead of Devise's form.
    def show
      super do |user|
        next if user.errors.empty?

        return redirect_to new_user_confirmation_path, inertia: { errors: { confirmation: user.errors.full_messages } }
      end
    end

    def new
      render_inertia 'auth/ResendConfirmationPage', meta: page_meta(title: 'Resend the confirmation email - QUL',
                                                                    robots: 'noindex',)
    end
  end
end
