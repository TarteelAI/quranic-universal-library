# frozen_string_literal: true

# A request shows on the public list only once an editor has reviewed it in the CMS, whatever its
# status. The column is added with a default of true, so every request that already exists counts
# as reviewed and the list keeps them; the default then becomes false for new requests. Both steps
# change the catalog only (no table rewrite, no row update), and a short lock timeout makes the
# migration fail and roll back, rather than hold up the table, when another query keeps the lock.
# Reversible: a rollback drops the column, and unreviewed requests show again. Running it again
# marks every request reviewed, so review the pending requests in the CMS before re-applying it.
class AddReviewedToResourceRequests < ActiveRecord::Migration[8.0]
  def change
    reversible do |direction|
      direction.up { set_lock_timeout }
      direction.down { set_lock_timeout }
    end
    # Two statements, so the existing rows take the first default.
    add_column :resource_requests, :reviewed, :boolean, null: false, default: true # rubocop:disable Rails/BulkChangeTable
    change_column_default :resource_requests, :reviewed, from: true, to: false
  end

  private

  # For this migration's transaction only.
  def set_lock_timeout
    execute "SET LOCAL lock_timeout = '5s'"
  end
end
