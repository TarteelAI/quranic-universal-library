# frozen_string_literal: true

# A request shows on the public list only once an editor has reviewed it in the CMS, apart from
# fulfilling it (the status). The column is added with a default of true, so every request that
# already exists counts as reviewed and the list keeps them; the default then becomes false for
# new requests. Both steps change the catalog only (no table rewrite, no row update), so the
# table is locked for a moment.
# Reversible: a rollback drops the column, and unreviewed requests show again.
class AddReviewedToResourceRequests < ActiveRecord::Migration[8.0]
  def change
    # Two statements, so the existing rows take the first default.
    add_column :resource_requests, :reviewed, :boolean, null: false, default: true # rubocop:disable Rails/BulkChangeTable
    change_column_default :resource_requests, :reviewed, from: true, to: false
  end
end
