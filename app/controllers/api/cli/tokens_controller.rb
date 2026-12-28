# frozen_string_literal: true

module Api
  module Cli
    # The qul CLI's token endpoints, JSON whatever the page groups. A Bearer token is the only
    # credential: no session, cookie or CSRF token is read or written.
    # - POST /api/cli/token exchanges a code from /cli/authorize (CliAuthorizationCode) with its
    #   code_verifier and redirect_uri (none in manual mode) for a CliToken, answered this once.
    # - GET /api/cli/me gives the user's full name (never the email), the token and the download
    #   mode (DownloadMode).
    # - DELETE /api/cli/token revokes the token it is sent with.
    # Errors are OAuth-style JSON ({ error, error_description }); an unknown, revoked or expired
    # token is a 401.
    class TokensController < ActionController::API
      include ActionController::HttpAuthentication::Token::ControllerMethods

      rate_limit to: 10, within: 1.minute, only: :create, store: RateLimits::STORE,
                 with: -> { render_error :too_many_requests, 'slow_down', 'Too many requests. Try again in a minute.' }

      before_action :no_store
      before_action :authenticate_token, except: :create

      def show
        render json: {
          user: { name: @token.user.full_name },
          token: { name: @token.name, prefix: @token.token_prefix, scopes: CliToken::SCOPES,
                   created_at: @token.created_at.iso8601, expires_at: @token.expires_at.iso8601, },
          download_mode: DownloadMode.current,
        }
      end

      def create
        code = consume_code
        return render_error(:bad_request, 'invalid_grant', 'The code is unknown, expired or used.') unless code

        render_token(*CliToken.issue!(user: code.user, name: code.client_label))
      rescue ActiveRecord::RecordInvalid => e
        render_error :forbidden, 'token_limit', e.record.errors.full_messages.to_sentence
      end

      def destroy
        @token.revoke!
        head :no_content
      end

      private

      def authenticate_token
        @token = authenticate_with_http_token { |token, _options| CliToken.authenticate(token) }
        return if @token

        response.headers['WWW-Authenticate'] = 'Bearer realm="QUL", error="invalid_token"'
        render_error :unauthorized, 'invalid_token', 'Sign in with `qul auth login`, or set QUL_TOKEN.',
                     download_mode: DownloadMode.current
      end

      def consume_code
        CliAuthorizationCode.consume!(params[:code].to_s, code_verifier: params[:code_verifier].to_s,
                                                          redirect_uri: params[:redirect_uri].presence,)
      end

      def render_token(token, plaintext)
        render status: :created, json: {
          access_token: plaintext, token_type: 'Bearer', scope: CliToken::SCOPES.join(' '),
          expires_at: token.expires_at.iso8601,
        }
      end

      def render_error(status, error, description, **extra)
        render status:, json: { error:, error_description: description, **extra }
      end
    end
  end
end
