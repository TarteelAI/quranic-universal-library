# frozen_string_literal: true

# Same as production, except for the settings below.
require_relative 'production'

Rails.application.configure do
  # Refuse destructive database tasks.
  config.active_record.protected_environments = ['production', 'staging']
end
