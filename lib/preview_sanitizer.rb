# frozen_string_literal: true

# Removes personal data and credentials from a copy of the two databases, so it can be the template
# of pull request previews. Each database is scrubbed and then searched in one transaction: an email
# address at a real domain rolls it back and fails the run, and so does a listed table that
# is gone: a renamed table must be listed again.
class PreviewSanitizer
  EMAIL = '[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+'
  # Reserved domains, which never receive mail (RFC 2606).
  SYNTHETIC = '[a-z0-9._%+-]+@[a-z0-9.-]+\.(test|invalid)(?!\.?[a-z0-9-])'

  EMPTIED = {
    ApplicationRecord => [
      'active_admin_comments', 'admin_users', 'cli_authorization_codes', 'cli_tokens', 'contact_messages',
      'database_backups', 'feedbacks', 'proof_read_comments', 'user_downloads', 'versions',
    ],
    QulQuranRecord => ['api_client_request_stats', 'api_clients', 'feedbacks'],
  }.freeze

  # Rows other tables point to stay, with only these columns: any other column, a new one too, goes
  # back to its default or to the value in REPLACED. No default password can sign in.
  KEPT = {
    'users' => ['id', 'role', 'approved', 'confirmed_at', 'created_at', 'updated_at'],
    'user_projects' => [
      'id', 'user_id', 'resource_content_id', 'approved', 'review_process_acknowledgment', 'created_at', 'updated_at',
    ],
  }.freeze
  REPLACED = {
    'users' => { 'email' => "'user-' || id || '@example.test'", 'first_name' => "'Preview'", 'last_name' => "'User'" },
  }.freeze

  CLEARED = { 'apps' => 'contact', 'resource_permissions' => 'contact_info' }.freeze

  # Text the site shows, which can hold an email address.
  REDACTED = {
    ApplicationRecord => {
      'resource_requests' => ['title', 'description', 'author', 'book_name', 'publisher', 'license_details',
                              'source_url',],
    },
    QulQuranRecord => { 'data_sources' => ['name'], 'resource_contents' => ['resource_info'] },
  }.freeze

  class Leak < StandardError; end

  def self.run!
    PreviewDatabases.check_names!(/\Agolden_/)
    EMPTIED.each_key { |model| new(model).run! }
  end

  def initialize(model)
    @model = model
    @db = model.connection
  end

  def run!
    scrub!
    # The old rows are still in the table files, which a template copy takes as they are.
    rewritten.each { |table| @db.execute("VACUUM (FULL, ANALYZE) #{table}") }
  end

  def scrub!
    @db.transaction do
      @db.execute("TRUNCATE #{EMPTIED.fetch(@model).join(', ')}")
      scrub_accounts if @model == ApplicationRecord
      REDACTED.fetch(@model).each { |table, columns| redact(table, columns) }
      check!
    end
  end

  private

  def scrub_accounts
    KEPT.each do |table, kept|
      columns = @db.columns(table).map(&:name) - kept
      values = columns.map { |column| "#{@db.quote_column_name(column)} = #{REPLACED.dig(table, column) || 'DEFAULT'}" }
      @db.execute("UPDATE #{table} SET #{values.join(', ')}")
    end
    CLEARED.each { |table, column| @db.execute("UPDATE #{table} SET #{column} = NULL WHERE #{column} IS NOT NULL") }
  end

  def redact(table, columns)
    columns.each do |column|
      @db.execute(<<~SQL.squish)
        UPDATE #{table} SET #{column} = regexp_replace(#{column}, '#{EMAIL}', 'redacted@example.test', 'gi')
        WHERE #{column} ~* '#{EMAIL}'
      SQL
    end
  end

  # Searches every text, JSON and array column of every table, so a new table is covered too.
  def check!
    leaks = text_columns.filter_map do |table, column|
      count = @db.select_value(<<~SQL.squish)
        SELECT count(*) FROM #{table} WHERE #{column}::text LIKE '%@%'
        AND regexp_replace(#{column}::text, '#{SYNTHETIC}', '', 'gi') ~* '#{EMAIL}'
      SQL
      "#{table}.#{column} (#{count} rows)" if count.positive?
    end
    raise Leak, "Real email addresses are left in #{@db.current_database}: #{leaks.join(', ')}" if leaks.any?
  end

  def text_columns
    @db.select_rows(<<~SQL.squish)
      SELECT c.oid::regclass::text, quote_ident(a.attname)
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
      JOIN pg_type t ON t.oid = a.atttypid
      WHERE c.relkind IN ('r', 'm') AND n.nspname NOT LIKE 'pg\\_%' AND n.nspname <> 'information_schema'
        AND (t.typcategory IN ('S', 'A') OR t.typname IN ('json', 'jsonb', 'hstore', 'xml'))
      ORDER BY 1, 2
    SQL
  end

  def rewritten
    tables = REDACTED.fetch(@model).keys
    @model == ApplicationRecord ? tables + KEPT.keys + CLEARED.keys : tables
  end
end
