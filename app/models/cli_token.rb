# frozen_string_literal: true

# A token the qul CLI sends as `Authorization: Bearer <token>` to act for a user (Api::Cli::TokensController,
# from a code of CliAuthorizationCode). Only the token's SHA-256 digest is stored, beside its first
# characters (`token_prefix`) for the user to recognise it; the token itself is returned once, by .issue!.
# A token works until it is revoked or expires, and a user has at most ACTIVE_LIMIT active tokens.
# Scopes are the column default, ["read"].
class CliToken < ApplicationRecord
  PREFIX = 'qul_'
  ACTIVE_LIMIT = 20
  TTL = 1.year

  belongs_to :user

  scope :active, -> { where(revoked_at: nil).where('expires_at IS NULL OR expires_at > ?', Time.current) }

  validates :name, presence: true, length: { maximum: 100 }
  validate :within_the_active_limit, on: :create

  # Saves a new token for the user; returns the record and the token, which is not kept. The user's row
  # lock keeps concurrent issues within ACTIVE_LIMIT.
  def self.issue!(user:, name:)
    token = "#{PREFIX}#{SecureRandom.base58(40)}"
    record = user.with_lock do
      create!(user:, name:, token_digest: digest(token), token_prefix: token[0, PREFIX.length + 8],
              expires_at: TTL.from_now,)
    end
    [record, token]
  end

  # The active token with this value, its use recorded, or nil; nil too while its user is locked.
  def self.authenticate(token)
    record = active.find_by(token_digest: digest(token))
    return if record.nil? || record.user.access_locked?

    record.tap { record.update!(last_used_at: Time.current) }
  end

  def self.digest(token)
    OpenSSL::Digest::SHA256.hexdigest(token)
  end

  # Revokes the token if it is still active; true when this call revoked it. One conditional UPDATE, so
  # of two concurrent revokes only one wins, and an expired token is left as it is.
  def revoke!
    now = Time.current
    revoked = CliToken.active.where(id:).update_all(revoked_at: now, updated_at: now) == 1
    reload if revoked
    revoked
  end

  private

  def within_the_active_limit
    return unless CliToken.active.where(user_id:).count >= ACTIVE_LIMIT

    errors.add(:base, :active_limit, message: "You have #{ACTIVE_LIMIT} active CLI tokens. " \
                                              "Sign out of the CLI somewhere (qul auth logout) to add another.",)
  end
end
