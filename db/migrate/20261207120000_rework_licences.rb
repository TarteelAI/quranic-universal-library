# frozen_string_literal: true
class ReworkLicences < ActiveRecord::Migration[8.0]
  def change
    change_table :licences, bulk: true do |t|
      t.rename :allowed, :allowed_usage
      t.rename :allowed_with_permission, :allowed_usage_with_permission
      t.rename :prohibited, :prohibited_usage
      t.rename :conditions, :terms_and_conditions
      t.remove :terms, type: :text
      t.boolean :publish_on_qul, null: false, default: false
      t.string :title, null: false
    end

    create_table :resource_licences do |t|
      t.integer :resource_content_id, null: false, index: { unique: true }
      t.references :licence, null: false, foreign_key: true
      t.string :confidence, null: false, default: 'unverified'
      t.boolean :published, null: false, default: false
      t.text :attribution
      t.text :credits
      t.text :special_thanks
      t.string :source_url
      t.text :notes

      t.timestamps
    end
  end
end
