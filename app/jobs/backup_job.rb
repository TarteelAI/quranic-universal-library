# frozen_string_literal: true

require 'sidekiq-scheduler'

class BackupJob < ApplicationJob
  queue_as :default

  def perform(tag = nil)
    return unless Rails.env.production?

    require Rails.root.join('lib', 'utils', 'db_backup.rb').to_s
    Utils::DbBackup.run(tag)
  rescue StandardError => e
    # Report every failure, not only the last retry.
    Sentry.capture_exception(e)
    raise
  end
end
