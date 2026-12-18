# frozen_string_literal: true

module Users
  class UnlocksController < Devise::UnlocksController
    include InertiaPages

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
