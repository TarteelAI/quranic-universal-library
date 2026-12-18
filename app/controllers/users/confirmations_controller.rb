# frozen_string_literal: true

module Users
  class ConfirmationsController < Devise::ConfirmationsController
    include InertiaPages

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
