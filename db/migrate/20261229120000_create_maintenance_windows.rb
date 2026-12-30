# frozen_string_literal: true

# The site wide maintenance switch (MaintenanceMode): the site is under maintenance while this
# table has a row. A flag file inside the container was lost on every deploy; a row is shared by
# every app process and survives a restart.
# Reversible: a rollback drops the table, which turns maintenance off.
class CreateMaintenanceWindows < ActiveRecord::Migration[8.0]
  def change
    create_table :maintenance_windows do |t|
      t.datetime :started_at, null: false
      t.datetime :eta
      t.text :message
      t.string :token
      t.timestamps
    end
  end
end
