# frozen_string_literal: true

require 'open3'

module Utils
  class DbBackup
    include ActionView::Helpers::NumberHelper

    STORAGE_PATH = Rails.root.join('tmp', 'database_dumps').to_s.freeze

    attr_accessor :config,
                  :backup_name,
                  :options

    class << self
      def run(tag, options: { binary: false })
        FileUtils.mkdir_p(STORAGE_PATH)

        databases.each do |key, config|
          Utils::DbBackup.new(key, config, options).run(tag)
        end
      end

      private

      # Read connection settings from database.yml (via the models' connections)
      # so the backup always targets the same databases as the app.
      def databases
        {
          quran_content: connection_config(QulQuranRecord),
          cms: connection_config(ApplicationRecord),
        }
      end

      def connection_config(model)
        model.connection_db_config.configuration_hash
          .slice(:host, :port, :database, :username, :password)
          .compact_blank
      end
    end

    def initialize(key, db_config, options = { binary: false })
      @backup_name = key
      @config = db_config
      @options = options
    end

    def run(tag)
      FileUtils.mkdir_p(STORAGE_PATH)

      dump(pg_dump_command)
      dump(binary_dump_command) if export_binary?

      return unless Rails.env.production?

      compress
      upload(tag)
    ensure
      # Also after a failure: a partial dump must not fill the pod's disk.
      clean_up if Rails.env.production?
    end

    def upload(tag)
      store(dump_file_name, backup_name, tag)
      store(binary_dump_file_name, "#{backup_name}_binary", tag) if export_binary?
    end

    def clean_up
      FileUtils.rm_rf(STORAGE_PATH)
    end

    def compress
      system('bzip2', dump_file_name, exception: true)

      @dump_file_name = "#{dump_file_name}.bz2"

      return unless export_binary?

      system('bzip2', binary_dump_file_name, exception: true)
      @binary_dump_file_name = "#{binary_dump_file_name}.bz2"
    end

    protected

    def store(path, database_name, tag)
      File.open(path) do |file|
        backup = DatabaseBackup.new(database_name:, tag:, size: number_to_human_size(file.size))
        backup.backup_file.attach(io: file, filename: File.basename(path), content_type: 'application/x-bzip2')
        backup.save!
      end
    end

    def export_binary?
      options[:binary]
    end

    # Runs pg_dump without printing the command. Its error output can name the connection, so the
    # raised message has those values removed.
    def dump(command)
      _output, errors, status = Open3.capture3(pg_env, *command)
      raise "pg_dump of #{backup_name} failed: #{redact(errors)}" unless status.success?
    end

    def redact(text)
      values = config.values_at(:password, :host, :database, :username, :port).compact_blank.map(&:to_s)
      text.gsub(Regexp.union(values), '[FILTERED]').gsub(/\([\h.:]+\)/, '([FILTERED])').strip
    end

    # The connection goes in the environment: command arguments show in process lists and logs.
    def pg_env
      {
        'PGHOST' => config[:host],
        'PGPORT' => config[:port],
        'PGUSER' => config[:username],
        'PGPASSWORD' => config[:password],
        'PGDATABASE' => config[:database],
      }.compact_blank.transform_values(&:to_s)
    end

    # pg_restore --host localhost --port 5432 --username <USERNAME> --dbname <DATABASENAME> --no-owner --no-privileges --no-tablespaces --no-acl -v "<BACKUPFILENAME>"
    def binary_dump_command
      [
        'pg_dump',
        '-b', # include large objects
        '-E', 'UTF-8',
        '-f', binary_dump_file_name,
        '--no-owner',
        '--no-privileges',
        '--no-tablespaces',
        '-F', 'c', # custom format for pg_restore
        '-Z', '9',
        '--clean', # drop tables on restore
      ]
    end

    def pg_dump_command
      [
        'pg_dump',
        "--file=#{dump_file_name}",
        '--no-owner',
        '--no-privileges',
      ]
    end

    def dump_file_name
      @dump_file_name ||= "#{STORAGE_PATH}/#{backup_name}-sql-#{Time.current.strftime('%b-%d-%Y-%I-%M-%P')}.sql"
    end

    def binary_dump_file_name
      @binary_dump_file_name ||= "#{STORAGE_PATH}/#{backup_name}-binary-#{Time.current.strftime('%b-%d-%Y-%I-%M-%P')}"
    end
  end
end
