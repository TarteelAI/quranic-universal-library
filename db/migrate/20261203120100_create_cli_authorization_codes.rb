# One-time codes from the browser sign-in that the `qul` CLI exchanges for a token, with the
# PKCE challenge the exchange must match. Only a SHA-256 digest of the code is stored. A code is
# single-use (`consumed_at`) and short-lived (`expires_at`); `redirect_uri` is the CLI's loopback
# callback, blank when the user copies the code by hand.
# Reversible: a rollback drops the table and every pending code with it.
class CreateCliAuthorizationCodes < ActiveRecord::Migration[8.0]
  def change
    create_table :cli_authorization_codes do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.string :code_digest, null: false, index: { unique: true }
      t.string :code_challenge, null: false
      t.string :code_challenge_method, null: false
      t.string :redirect_uri
      t.string :state
      t.string :client_name
      t.datetime :expires_at, null: false
      t.datetime :consumed_at
      t.timestamps
    end
  end
end
