# frozen_string_literal: true

# A one-time code the consent page /cli/authorize (Cli::AuthorizationsController) issues to the qul
# CLI once a signed-in user allows it, and POST /api/cli/token exchanges for a CliToken: the OAuth
# authorization code of a native app (RFC 8252), with PKCE (RFC 7636, S256 only). The code goes to
# the CLI's loopback listener, `http://127.0.0.1:<port>/callback` or `http://localhost:<port>/callback`,
# and to no other address; in manual mode (no redirect_uri) the page shows it to paste instead.
#
# Only the code's SHA-256 digest is stored. It works once, for TTL, and only with the verifier whose
# challenge it was issued for and the redirect_uri it was issued to. A user gets at most HOURLY_LIMIT
# codes an hour.
class CliAuthorizationCode < ApplicationRecord
  TTL = 5.minutes
  HOURLY_LIMIT = 30
  CHALLENGE_METHOD = 'S256'
  LOOPBACK_URI = %r{\Ahttp://(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})/callback\z}
  # A verifier is 43 to 128 unreserved characters; its S256 challenge is its base64url SHA-256.
  CHALLENGE = /\A[A-Za-z0-9_-]{43}\z/
  VERIFIER = /\A[A-Za-z0-9._~-]{43,128}\z/

  belongs_to :user

  validates :code_challenge, format: { with: CHALLENGE, message: 'must be a base64url SHA-256 (43 characters)' }
  validates :code_challenge_method, inclusion: { in: [CHALLENGE_METHOD], message: "must be #{CHALLENGE_METHOD}" }
  validate :redirect_uri_is_loopback, unless: :manual?
  validates :state, presence: true, length: { maximum: 255 }, unless: :manual?
  validates :client_name, length: { maximum: 100 }
  validate :within_the_hourly_limit, on: :create

  def self.loopback_uri?(uri)
    port = uri[LOOPBACK_URI, 1]
    port.present? && port.to_i <= 65_535
  end

  # Errors name the query parameters the CLI sends (redirect_uri, code_challenge, …).
  def self.human_attribute_name(attribute, _options = {})
    attribute.to_s
  end

  # The code issued for this code_verifier and redirect_uri (nil in manual mode), if it was unused
  # and unexpired and its user is not locked. A code is used up by its first exchange, whether that one
  # matches or not: only one request can win the UPDATE.
  def self.consume!(code, code_verifier:, redirect_uri:)
    record = find_by(code_digest: CliToken.digest(code))
    return unless record

    now = Time.current
    unused = where(id: record.id, consumed_at: nil).where('expires_at > ?', now)
    return unless unused.update_all(consumed_at: now) == 1

    record if record.redirect_uri == redirect_uri && record.verifier_matches?(code_verifier) &&
              !record.user.access_locked?
  end

  def manual?
    redirect_uri.nil?
  end

  # What the consent page and the token it leads to call the client.
  def client_label
    client_name || 'QUL CLI'
  end

  # Saves the code; returns it, which is not kept. The user's row lock keeps concurrent consents within
  # HOURLY_LIMIT.
  def issue!
    code = SecureRandom.urlsafe_base64(32)
    user.with_lock { update!(code_digest: CliToken.digest(code), expires_at: TTL.from_now) }
    code
  end

  def verifier_matches?(verifier)
    return false unless verifier.match?(VERIFIER)

    challenge = Base64.urlsafe_encode64(OpenSSL::Digest::SHA256.digest(verifier), padding: false)
    ActiveSupport::SecurityUtils.secure_compare(challenge, code_challenge)
  end

  private

  def redirect_uri_is_loopback
    return if self.class.loopback_uri?(redirect_uri)

    errors.add(:redirect_uri, 'must be http://127.0.0.1:<port>/callback or http://localhost:<port>/callback')
  end

  def within_the_hourly_limit
    return unless CliAuthorizationCode.where(user_id:, created_at: 1.hour.ago..).count >= HOURLY_LIMIT

    errors.add(:base, :hourly_limit, message: "You can authorize the CLI at most #{HOURLY_LIMIT} times an hour. " \
                                              "Try again later.",)
  end
end
