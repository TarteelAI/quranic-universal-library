# frozen_string_literal: true

# Personal access token for the qul CLI (`Authorization: Bearer <token>`). Stores only the SHA-256
# digest and non-secret prefix; active until revoked or expired, capped at ACTIVE_LIMIT per user. Works
# only while the user could sign in, and a password change revokes it (User#revoke_cli_access).
class CliToken < ApplicationRecord
  PREFIX = 'qul_'
  SCOPES = ['read'].freeze
  ACTIVE_LIMIT = 20
  TTL = 1.year
  LAST_USED_THROTTLE = 5.minutes
  KEEP_INACTIVE = 30.days

  belongs_to :user

  scope :active, -> { where(revoked_at: nil).where('expires_at > ?', Time.current) }

  validates :name, presence: true, length: { maximum: 100 }
  validate :within_the_active_limit, on: :create

  def self.issue!(user:, name:)
    token = "#{PREFIX}#{SecureRandom.base58(40)}"
    record = user.with_lock do
      delete_old(user)
      create!(user:, name:, token_digest: digest(token), token_prefix: token[0, PREFIX.length + 8],
              expires_at: TTL.from_now,)
    end
    [record, token]
  end

  def self.authenticate(token)
    record = active.find_by(token_digest: digest(token))
    record.tap(&:record_use) if record&.user&.active_for_authentication?
  end

  # Each new token clears the user's tokens that stopped working long ago, so no job has to.
  def self.delete_old(user)
    limit = KEEP_INACTIVE.ago
    where(user:).and(where(revoked_at: ...limit).or(where(expires_at: ...limit))).delete_all
  end
  private_class_method :delete_old

  # Revokes the user's active tokens and returns how many there were.
  def self.revoke_user_tokens!(user)
    now = Time.current
    active.where(user:).update_all(revoked_at: now, updated_at: now)
  end

  def self.digest(token)
    OpenSSL::Digest::SHA256.hexdigest(token)
  end

  def scopes
    SCOPES
  end

  def status
    if revoked_at
      'revoked'
    else
      expires_at.future? ? 'active' : 'expired'
    end
  end

  # Revokes the token if it is still active; true when this call revoked it. One conditional UPDATE, so
  # of two concurrent revokes only one wins, and an expired token is left as it is.
  def revoke!
    now = Time.current
    revoked = CliToken.active.where(id:).update_all(revoked_at: now, updated_at: now) == 1
    reload if revoked
    revoked
  end

  def record_use
    update_column(:last_used_at, Time.current) if last_used_at.nil? || last_used_at < LAST_USED_THROTTLE.ago
  end

  private

  def within_the_active_limit
    return unless CliToken.active.where(user_id:).count >= ACTIVE_LIMIT

    errors.add(:base, :active_limit, message: "You have #{ACTIVE_LIMIT} active CLI tokens. " \
                                              "Sign out of the CLI somewhere (qul auth logout) to add another.",)
  end
end
