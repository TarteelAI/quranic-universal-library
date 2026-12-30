# frozen_string_literal: true

class MaintenanceMode
  # The maintenance state every app process shares: the newest row of maintenance_windows in the
  # CMS database, so it survives a deploy or a restart.
  #
  # A request never waits on the database for it. Each process keeps the last answer in memory
  # and asks again at most once every TTL seconds, whatever the traffic: one request does the
  # query and the others carry on with the answer they have. A change made in another process
  # (rails runner, another container) is therefore seen within TTL seconds.
  #
  # When the query fails (database down, table not migrated yet) the last answer stays. A process
  # that has never had an answer treats the site as live.
  class Store
    TTL = 5 # seconds

    def initialize(ttl: TTL)
      @ttl = ttl
      @lock = Mutex.new
      @status = nil
      @checked_at = nil
    end

    # The stored window as a Hash, {} when maintenance is off.
    def status
      refresh if stale?
      @status || {}
    end

    def on?
      status.any?
    end

    def write(attributes)
      window = MaintenanceWindow.transaction do
        MaintenanceWindow.delete_all
        MaintenanceWindow.create!(attributes)
      end
      remember(present(window))
    end

    def clear
      MaintenanceWindow.delete_all
      remember({})
    end

    # Forget the answer, so the next call asks the database.
    def reset
      @lock.synchronize do
        @status = nil
        @checked_at = nil
      end
    end

    private

    def stale?
      @checked_at.nil? || now - @checked_at >= @ttl
    end

    def refresh
      # Only the very first check makes other threads wait. After that a thread that finds a
      # refresh under way uses the answer it has.
      return @lock.synchronize { load if stale? } if @checked_at.nil?
      return unless @lock.try_lock

      begin
        load if stale?
      ensure
        @lock.unlock
      end
    end

    def load
      @status = read
    rescue StandardError => e
      Rails.logger&.warn("[MaintenanceMode] state not read, keeping the last one: #{e.class}: #{e.message}")
    ensure
      @checked_at = now
    end

    def read
      MaintenanceWindow.with_connection do
        MaintenanceWindow.uncached { present(MaintenanceWindow.order(:id).last) }
      end
    end

    # A window is never an empty Hash, so "on" does not depend on which columns are filled.
    def present(window)
      window ? { 'on' => true }.merge(window.payload) : {}
    end

    def remember(status)
      @lock.synchronize do
        @status = status
        @checked_at = now
      end
      status
    end

    def now
      Process.clock_gettime(Process::CLOCK_MONOTONIC)
    end
  end
end
