# Personal access tokens for the `qul` CLI, one row per token a signed-in user issued. Only a
# SHA-256 digest of the token is stored; the short prefix is not secret and lets a user tell
# tokens apart. A token is active until it is revoked or, when it has one, it expires.
# Reversible: a rollback drops the table, and every issued token stops working.
class CreateCliTokens < ActiveRecord::Migration[8.0]
  def change
    create_table :cli_tokens do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :name, null: false
      t.string :token_digest, null: false, index: { unique: true }
      t.string :token_prefix, null: false
      t.string :scopes, array: true, null: false, default: ['read']
      t.datetime :last_used_at
      t.datetime :expires_at
      t.datetime :revoked_at
      t.timestamps
    end
  end
end
