# frozen_string_literal: true

module Users
  # Sign-in (/users/sign_in), an Inertia page (auth/SignInPage). A wrong email or password comes
  # back to the form through Users::FailureApp. A signed-in user leaves with a full visit, so the
  # header, the CSRF token of the layout and every kept page start again with the account.
  class SessionsController < Devise::SessionsController
    include InertiaPages

    before_action :store_return_url, only: [:new]

    def new
      render_inertia 'auth/SignInPage', locals: { email: sign_in_params[:email].to_s },
                                        meta: page_meta(title: 'Sign in - QUL', robots: 'noindex')
    end

    def create
      super do |user|
        return redirect_to after_sign_in_path_for(user), inertia: { full_page: true } if request.inertia?
      end
    end

    protected

    # store_location_for keeps only the path, so an off-site URL can't be used as a redirect target
    def store_return_url
      return_to = params[:user_return_to]
      store_location_for(:user, return_to) if return_to.is_a?(String) && return_to.present?
    end
  end
end
