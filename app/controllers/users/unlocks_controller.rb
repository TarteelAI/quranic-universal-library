# frozen_string_literal: true

module Users
  # Unlock instructions (/users/unlock/new) as an Inertia page, and the link of the unlock email
  # (/users/unlock?unlock_token=…). Devise is paranoid here: a request goes to sign-in with the
  # same notice whether or not the email has an account.
  class UnlocksController < Devise::UnlocksController
    include InertiaPages

    # A link that unlocks nothing (a wrong or used token) goes to the form with the reason as the
    # `unlock` error, instead of Devise's form.
    def show
      super do |user|
        next if user.errors.empty?

        return redirect_to new_user_unlock_path, inertia: { errors: { unlock: user.errors.full_messages } }
      end
    end

    def new
      render_inertia 'auth/UnlockPage', meta: page_meta(title: 'Unlock your account - QUL', robots: 'noindex')
    end
  end
end
