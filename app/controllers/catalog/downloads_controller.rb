# frozen_string_literal: true

module Catalog
  # File downloads on the slug URL (/resources/:type/:slug/download/:file_id) and legacy token URL
  # (/resources/:type/:token/download). Redirects to storage with X-QUL-File-* headers; GET counts
  # the download, HEAD does not. CLI requests (Bearer token, X-QUL-Client, or Accept: application/json)
  # receive JSON for 401/403/429; anonymous and Bearer requests skip session write-back and XSRF.
  class DownloadsController < ApplicationController
    include ActiveStorage::SetCurrent

    RATE_LIMIT = Integer(ENV['QUL_DOWNLOAD_RATE_LIMIT'].presence || '60', 10)
    raise ArgumentError, "QUL_DOWNLOAD_RATE_LIMIT must be positive, not #{RATE_LIMIT}" unless RATE_LIMIT.positive?

    # Case-insensitive scheme (RFC 9110); bare `Bearer` is still a Bearer request (401).
    BEARER = /\ABearer(?:\s|\z)/i
    SIGN_IN_HINT = 'Sign in with `qul auth login`, or set QUL_TOKEN.'

    before_action do
      response.headers['X-Robots-Tag'] = 'noindex'
      request.session_options[:skip] = true if bearer_token? || !user_signed_in?
    end

    rate_limit to: RATE_LIMIT, within: 1.minute, store: RateLimits::STORE,
               with: -> { refuse :too_many_requests, 'slow_down', 'Too many downloads. Try again in a minute.' }

    before_action :authenticate_cli_token, if: :bearer_token?

    def show
      resource = DownloadableResource.where(resource_type: params[:type]).find_by_slug_or_id!(params[:slug])
      send_download resource.downloadable_files.find(params.expect(:file_id))
    end

    def token
      send_download DownloadableFile.find_by!(token: params.expect(:token))
    end

    private

    def send_download(file)
      resource = file.downloadable_resource
      raise ActiveRecord::RecordNotFound unless file.published? && resource.published? && file.file.attached?
      unless ResourcePage.download_allowed?(resource, current_user)
        return refuse(:forbidden, 'restricted', 'This resource is not available for download.')
      end

      return require_sign_in(resource, file) unless current_user || DownloadMode.public?

      redirect_to_file file
    end

    # A Bearer request is the token's user, never the session's.
    def current_user
      bearer_token? ? @cli_token&.user : super
    end

    def bearer_token?
      BEARER.match?(request.authorization.to_s)
    end

    def authenticate_cli_token
      token = request.authorization.from(6).strip
      @cli_token = CliToken.authenticate(token) if token.present?
      return if @cli_token

      response.headers['WWW-Authenticate'] = 'Bearer realm="QUL", error="invalid_token"'
      refuse :unauthorized, 'invalid_token', "The token is unknown, expired or revoked. #{SIGN_IN_HINT}",
             download_mode: DownloadMode.current, authorize_url: cli_authorize_url
    end

    def require_sign_in(resource, file)
      if cli_request?
        return refuse(:unauthorized, 'sign_in_required', "Downloads need a QUL account. #{SIGN_IN_HINT}",
                      download_mode: DownloadMode.current, authorize_url: cli_authorize_url,)
      end

      redirect_to new_user_session_path(user_return_to: sign_in_return_path(resource, file))
    end

    def refuse(status, error, description, **extra)
      return render(status:, json: { error:, error_description: description, **extra }) if cli_request?

      render status:, plain: description
    end

    def cli_request?
      bearer_token? || request.headers['X-QUL-Client'].present? || request.format.json?
    end

    def redirect_to_file(file)
      file.count_download(current_user) unless request.head?
      blob = file.file.blob
      response.headers.merge!(blob_headers(blob))
      redirect_to blob.url, allow_other_host: true
    end

    def blob_headers(blob)
      {
        'X-QUL-File-MD5' => (Base64.decode64(blob.checksum).unpack1('H*') if blob.checksum.present?),
        'X-QUL-File-Byte-Size' => blob.byte_size.to_s,
        'X-QUL-File-Updated-At' => blob.created_at.utc.iso8601,
      }.compact
    end

    def sign_in_return_path(resource, file)
      return request.fullpath unless PageGroups.enabled?(:catalog)

      detail_resources_path(type: resource.resource_type, id: resource.to_param, download: file.id)
    end

    def protect_against_forgery?
      false
    end
  end
end
