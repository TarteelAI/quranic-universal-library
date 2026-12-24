# frozen_string_literal: true

module Cli
  # /cli/authorize consent page for `qul auth login` (loopback callback or manual mode).
  # Signs out-of-session visitors in first, validates PKCE/callback params, and issues or denies a code.
  class AuthorizationsController < InertiaController
    before_action :no_store
    before_action :require_sign_in

    rate_limit to: 10, within: 1.minute, only: :create, store: RateLimits::STORE,
               by: -> { current_user.id }, with: :render_rate_limited

    def new
      render_page authorization
    end

    def create
      return head :bad_request unless ['allow', 'deny'].include?(params[:decision])

      code = authorization
      return deny(code) if params[:decision] == 'deny'
      return render_page(code) if code.errors.any?

      issued = code.issue!
      code.manual? ? render_page(code, issued:) : leave(code, code: issued)
    end

    private

    # Sign-in is an old page, so an Inertia request leaves the app with a full visit. The way back is
    # kept in the session, not in the sign-in URL: it names the user's computer.
    def require_sign_in
      return if user_signed_in?

      store_location_for(:user, request.fullpath)
      inertia_location new_user_session_path
    end

    def authorization
      query = params.permit(:mode, :redirect_uri, :state, :code_challenge, :code_challenge_method, :client_name)
      manual = query[:mode] == 'manual'
      CliAuthorizationCode.new(
        user: current_user, redirect_uri: manual ? nil : query[:redirect_uri].to_s, state: manual ? nil : query[:state],
        code_challenge: query[:code_challenge].to_s, code_challenge_method: query[:code_challenge_method].to_s,
        client_name: query[:client_name].presence,
      ).tap(&:validate)
    end

    def deny(code)
      return render_page(code) if code.errors.any?

      leave(code, error: 'access_denied')
    end

    def leave(code, **answer)
      inertia_location code.manual? ? root_path : "#{code.redirect_uri}?#{answer.merge(state: code.state).to_query}"
    end

    def render_rate_limited
      code = authorization
      code.errors.add(:base, 'Too many requests. Try again in a minute.')
      render_page(code, status: :too_many_requests)
    end

    def render_page(code, issued: nil, status: code.errors.none? ? :ok : :bad_request)
      render_inertia 'cli/AuthorizePage', serializer: AuthorizationsNewResource,
                                          locals: { authorization: code, issued:, action: request.fullpath },
                                          status:,
                                          meta: page_meta(title: 'Authorize the QUL CLI - QUL', robots: 'noindex')
    end
  end
end
