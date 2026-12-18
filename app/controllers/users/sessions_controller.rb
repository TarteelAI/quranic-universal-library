# frozen_string_literal: true

module Users
  # A wrong email or password comes back to the form through Users::FailureApp. A signed-in user
  # leaves with a full visit, so the header, the CSRF token and the prefetched pages start again.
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

    # Only a local absolute path: a relative one ("@evil.com") would be redirected to as
    # https://host@evil.com, which Rails refuses with an error after sign-in.
    def store_return_url
      return_to = params[:user_return_to]
      return unless return_to.is_a?(String) && return_to.match?(%r{\A/(?![/\\])})

      store_location_for(:user, return_to)
    end
  end
end
