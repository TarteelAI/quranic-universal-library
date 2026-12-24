# frozen_string_literal: true

# One-time PKCE (S256) authorization code issued by /cli/authorize and exchanged at POST /api/cli/token.
# Only the SHA-256 digest is stored; codes last TTL, work once, and only redirect to a loopback callback
# (or none in manual mode).
class CliAuthorizationCode < ApplicationRecord
  TTL = 5.minutes
  CHALLENGE_METHOD = 'S256'
  LOOPBACK_URI = %r{\Ahttp://(?:127\.0\.0\.1|localhost):([1-9]\d{0,4})/callback\z}
  CHALLENGE = /\A[A-Za-z0-9_-]{43}\z/
  VERIFIER = /\A[A-Za-z0-9._~-]{43,128}\z/

  attribute :state, :string
  attribute :code_challenge_method, :string

  belongs_to :user

  validates :code_challenge, format: { with: CHALLENGE, message: 'must be a base64url SHA-256 (43 characters)' }
  validates :code_challenge_method, inclusion: { in: [CHALLENGE_METHOD], message: "must be #{CHALLENGE_METHOD}" }
  validate :redirect_uri_is_loopback, unless: :manual?
  validates :state, presence: true, length: { maximum: 255 }, unless: :manual?
  validates :client_name, length: { maximum: 100 },
                          format: { without: /[[:cntrl:]]/, message: 'must not contain control characters' }

  scope :unused, -> { where(consumed_at: nil).where('expires_at > ?', Time.current) }

  def self.loopback_uri?(uri)
    port = uri[LOOPBACK_URI, 1]
    port.present? && port.to_i <= 65_535
  end

  # Errors name the query parameters the CLI sends (redirect_uri, code_challenge, …).
  def self.human_attribute_name(attribute, _options = {})
    attribute.to_s
  end

  # Atomically consumes an unused, unexpired code for a user who can sign in; returns it only if verifier
  # and redirect_uri match.
  def self.consume!(code, code_verifier:, redirect_uri:)
    record = find_by(code_digest: CliToken.digest(code))
    return unless record

    return unless unused.where(id: record.id).update_all(consumed_at: Time.current) == 1

    record if record.redirect_uri == redirect_uri && record.verifier_matches?(code_verifier) &&
              record.user.active_for_authentication?
  end

  def manual?
    redirect_uri.nil?
  end

  def client_label
    client_name || 'QUL CLI'
  end

  # Clears the user's expired codes first, so they do not pile up.
  def issue!
    self.class.where(user:, expires_at: ..Time.current).delete_all
    code = SecureRandom.urlsafe_base64(32)
    assign_attributes(code_digest: CliToken.digest(code), expires_at: TTL.from_now)
    save!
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
end
