# frozen_string_literal: true

module Cli
  # /cli/authorize, the page where a signed-in user lets the qul CLI act for them, whatever the page
  # groups. `qul auth login` opens it with the parameters of a CliAuthorizationCode: redirect_uri (its
  # loopback listener), state, code_challenge, code_challenge_method=S256 and client_name, or
  # mode=manual in place of redirect_uri and state. A signed-out visitor signs in first and comes back.
  # Allowing (POST decision=allow) issues a one-time code: redirected to the listener with the state, or
  # in manual mode shown on the page to paste. Denying (decision=deny) sends error=access_denied to the
  # listener, even past the hourly limit. A request whose parameters are not valid shows why and never
  # leaves the site; any other decision is a 400.
  class AuthorizationsController < InertiaController
    rate_limit to: 10, within: 1.minute, only: :create, store: RateLimits::STORE,
               by: -> { current_user&.id || request.remote_ip }, with: -> { head :too_many_requests }

    before_action :require_sign_in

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
    rescue ActiveRecord::RecordInvalid
      # A concurrent consent took the hour's last code after this one was validated.
      render_page(code)
    end

    private

    # Sign-in is an old page, so an Inertia request leaves the app with a full visit.
    def require_sign_in
      inertia_location new_user_session_path(user_return_to: request.fullpath) unless user_signed_in?
    end

    # The request's code, validated: its errors are the page's problems.
    def authorization
      query = params.permit(:mode, :redirect_uri, :state, :code_challenge, :code_challenge_method, :client_name)
      manual = query[:mode] == 'manual'
      CliAuthorizationCode.new(
        user: current_user, redirect_uri: manual ? nil : query[:redirect_uri].to_s, state: manual ? nil : query[:state],
        code_challenge: query[:code_challenge].to_s, code_challenge_method: query[:code_challenge_method].to_s,
        client_name: query[:client_name].presence,
      ).tap(&:validate)
    end

    # A denial issues no code, so the hourly limit does not hold it back; an invalid redirect_uri or
    # challenge still does.
    def deny(code)
      return render_page(code) if code.errors.any? { |error| error.type != :hourly_limit }

      leave(code, error: 'access_denied')
    end

    # To the CLI's listener, which the code's validation proved is a loopback address; home in manual mode.
    def leave(code, **answer)
      inertia_location code.manual? ? root_path : "#{code.redirect_uri}?#{answer.merge(state: code.state).to_query}"
    end

    def render_page(code, issued: nil)
      render_inertia 'cli/AuthorizePage', serializer: AuthorizationsNewResource,
                                          locals: { authorization: code, issued:, action: request.fullpath },
                                          status: page_status(code),
                                          meta: page_meta(title: 'Authorize the QUL CLI - QUL', robots: 'noindex')
    end

    def page_status(code)
      return :ok if code.errors.none?

      code.errors.of_kind?(:base, :hourly_limit) ? :too_many_requests : :bad_request
    end
  end
end
