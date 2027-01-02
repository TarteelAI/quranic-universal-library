# frozen_string_literal: true

# The two databases of one pull request preview. TarteelAI/infra copies them from its sanitized
# templates (PreviewSanitizer) and gives the preview a login that owns only its own copies.
# They are kept across pushes, and dropped for a new copy when a migration the preview applied is no
# longer in the image, as after a rebase that removes or renames it.
module PreviewDatabases
  # Row of ar_internal_metadata: the migrations the template had. Some never have a file in the image
  # (old ones, or those of a newer qul-next), so they are not drift.
  BASELINE = 'preview_template_migrations'

  class Refused < StandardError; end
  class Dropped < StandardError; end

  # Before db:migrate on each start. Marks a new copy as a SnapshotClone, which dev:fake_accounts needs.
  def self.prepare!
    check_names!(/\Aqul_pr_\d+_/)
    baseline = metadata[BASELINE]
    return mark_new_copy! unless baseline

    removed = applied - migrations.migrations.map(&:version) - baseline.split(',').map(&:to_i)
    return if removed.empty?

    drop!
    raise Dropped, "This image no longer has migration #{removed.join(', ')}. Dropped the databases for a new copy."
  end

  # Staging and production have other names, so a task pointed at them stops before it changes anything.
  def self.check_names!(allowed)
    models.each do |model|
      name = model.connection_db_config.database
      raise Refused, "Refusing: the name #{name.inspect} does not match #{allowed.inspect}." unless allowed.match?(name)
    end
  end

  def self.models
    [ApplicationRecord, QulQuranRecord]
  end

  def self.mark_new_copy!
    real = ApplicationRecord.connection.select_value(
      "SELECT count(*) FROM users WHERE email !~* '^#{PreviewSanitizer::SYNTHETIC}$'",
    )
    raise Refused, "Refusing: #{real} users have a real email address. The template is not sanitized." if real.positive?

    models.each do |model|
      db = model.connection
      comment = db.quote(SnapshotClone.comment_for('the preview template'))
      db.execute("COMMENT ON DATABASE #{db.quote_table_name(db.current_database)} IS #{comment}")
    end
    metadata[BASELINE] = applied.join(',')
  end

  def self.drop!
    configs = models.map { |model| model.connection_db_config.configuration_hash }
    ActiveRecord::Base.connection_handler.clear_all_connections!(:all)
    # The CMS database last: it holds what says that both must go, if this stops halfway.
    configs.reverse_each do |config|
      server = PG.connect(
        host: config[:host], port: config[:port], user: config[:username], password: config[:password],
        sslmode: config[:sslmode], dbname: 'postgres',
      )
      server.exec("DROP DATABASE IF EXISTS #{server.quote_ident(config[:database])} WITH (FORCE)")
      server.close
    end
  end

  def self.applied = migrations.get_all_versions
  def self.migrations = ApplicationRecord.connection_pool.migration_context
  def self.metadata = ApplicationRecord.connection_pool.internal_metadata

  private_class_method :models, :mark_new_copy!, :drop!, :applied, :migrations, :metadata
end
