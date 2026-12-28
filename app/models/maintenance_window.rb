# frozen_string_literal: true

# The row that says the site is under maintenance. Read and written only through
# MaintenanceMode (lib/maintenance_mode/store.rb), never per request.
class MaintenanceWindow < ApplicationRecord
  def payload
    {
      'started_at' => started_at&.utc&.iso8601,
      'eta' => eta&.utc&.iso8601,
      'message' => message.presence,
      'token' => token.presence,
    }.compact
  end
end
