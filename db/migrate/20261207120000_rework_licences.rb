# frozen_string_literal: true

# Licences become the one place a resource's terms live, linked per resource content.
#
# - The usage lists are renamed and become HTML, so editors can add headings, lists and links.
#   `terms` (the long terms) folds into `terms_and_conditions` after the old one-line conditions.
# - `publish_on_qul` says whether resources under the licence may be published on QUL. Every
#   licence that exists now gets true, so nothing leaves the catalog on deploy.
# - resource_licences links a resource content to its licence (one row per content), with the
#   details that differ per resource: credit line, credits, special thanks, source and a note.
#   Most rows carry only the licence. The table is in the CMS database, keyed by
#   resource_content_id, because the content database is never migrated. Rows are copied from
#   resource_permissions, which is dropped later.
class ReworkLicences < ActiveRecord::Migration[8.0]
  LISTS = {
    allowed: :allowed_usage,
    allowed_with_permission: :allowed_usage_with_permission,
    prohibited: :prohibited_usage,
    conditions: :terms_and_conditions,
  }.freeze

  def up
    LISTS.each { |from, to| rename_column :licences, from, to }

    add_column :licences, :publish_on_qul, :boolean, null: false, default: false
    add_column :licences, :title, :string
    remove_column :licences, :terms

    create_table :resource_licences do |t|
      t.integer :resource_content_id, null: false, index: { unique: true }
      t.references :licence, null: false, foreign_key: true
      t.text :attribution
      t.text :credits
      t.text :special_thanks
      t.string :source_url
      t.text :notes

      t.timestamps
    end
  end

  def down
    drop_table :resource_licences

    change_table :licences, bulk: true do |t|
      t.text :terms
      t.remove :publish_on_qul
    end
    LISTS.each { |from, to| rename_column :licences, to, from }
  end
end
