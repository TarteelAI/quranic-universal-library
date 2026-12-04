# frozen_string_literal: true

module Catalog
  # File downloads, on the slug URL /resources/:type/:slug/download/:file_id (the id stands in
  # for the slug of a resource without one) and on the old token
  # URL /resources/:type/:token/download, with the same rules on both:
  # - an unpublished file, a file of an unpublished resource or a file without a blob is a 404;
  # - a restricted resource (DownloadableResource#restrict_download?) is blocked except for admins;
  # - in download mode `sign_in` an anonymous request goes to sign-in, which returns to the
  #   resource page with `?download=<file id>` (to the download itself while the catalog page
  #   group is off); in `public` mode the file is sent to anyone.
  # The file is a redirect to its storage URL, with the blob's MD5, size and creation time in
  # X-QUL-File-* headers, so the qul CLI can check a file against an older, cached manifest.
  # A GET counts the download (DownloadableFile#count_download); a HEAD does not.
  #
  # The qul CLI sends `Authorization: Bearer <token>` (CliToken) and is then that token's user, in
  # both modes; the session is never read for it, and a token that is unknown, expired or revoked
  # is a JSON 401, never an anonymous download. A CLI request (a Bearer token, the X-QUL-Client
  # header or Accept: application/json) gets its 401, 403 and 429 as JSON, where a browser gets
  # the sign-in redirect and plain text. Requests are limited per IP (QUL_DOWNLOAD_RATE_LIMIT a
  # minute, 60 by default).
  #
  # An anonymous or Bearer request leaves nothing in the browser: its session is not written back
  # (reading it for Devise would otherwise reissue an existing session cookie) and no XSRF cookie
  # is set. Every response is noindex (robots.txt also disallows both URLs).
  class DownloadsController < ApplicationController
    include ActiveStorage::SetCurrent

    # Base 10, so a leading zero is not octal; a blank value is the default, and 0 or less (which
    # would refuse every download) fails the boot.
    RATE_LIMIT = Integer(ENV['QUL_DOWNLOAD_RATE_LIMIT'].presence || '60', 10).tap do |limit|
      raise ArgumentError, "QUL_DOWNLOAD_RATE_LIMIT must be positive, not #{limit}" unless limit.positive?
    end

    # The scheme is case-insensitive (RFC 9110), and a bare `Bearer` (an empty QUL_TOKEN, its
    # trailing space stripped on the way) is still a Bearer request, answered with a 401. Only the
    # scheme is matched, so the pattern cannot backtrack; the token is what follows it, stripped.
    BEARER = /\ABearer(?:\s|\z)/i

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
      render_unauthorized 'invalid_token', 'The token is unknown, expired or revoked.'
    end

    def require_sign_in(resource, file)
      return render_unauthorized('sign_in_required', 'Downloads need a QUL account.') if cli_request?

      redirect_to new_user_session_path(user_return_to: sign_in_return_path(resource, file))
    end

    def render_unauthorized(error, description)
      render status: :unauthorized, json: {
        error:, error_description: "#{description} Sign in with `qul auth login`, or set QUL_TOKEN.",
        download_mode: DownloadMode.current, authorize_url: cli_authorize_url,
      }
    end

    # JSON for the CLI, plain text for a browser.
    def refuse(status, error, description)
      return render(status:, json: { error:, error_description: description }) if cli_request?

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

    # A blob made without a checksum has no MD5 header.
    def blob_headers(blob)
      {
        'X-QUL-File-MD5' => (Base64.decode64(blob.checksum).unpack1('H*') if blob.checksum.present?),
        'X-QUL-File-Byte-Size' => blob.byte_size.to_s,
        'X-QUL-File-Updated-At' => blob.created_at.iso8601,
      }.compact
    end

    # The new resource page starts the download from `?download=`. The old page does not, so with
    # the catalog group off sign-in returns to the download URL itself, as it always has.
    def sign_in_return_path(resource, file)
      return request.fullpath unless PageGroups.enabled?(:catalog)

      detail_resources_path(type: resource.resource_type, id: resource.to_param, download: file.id)
    end

    # GET only, and nothing here renders a form, so no CSRF token (and no XSRF cookie) is needed.
    def protect_against_forgery?
      false
    end
  end
end
