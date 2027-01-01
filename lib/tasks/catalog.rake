# frozen_string_literal: true

namespace :catalog do
  # These files hold catalog data, so they stay out of the repository: tmp/ is ignored.
  def tmp_path(given, default)
    tmp = Rails.root.join('tmp')
    path = Pathname(given.presence || tmp.join(default)).expand_path
    raise ArgumentError, "the file goes under #{tmp}/" unless path.to_s.start_with?("#{tmp}/")

    path
  end

  desc 'Give a slug to every resource that has none and report the rows changed'
  task backfill: :environment do
    report = Catalog::Backfill.run
    report.each { |step, rows| puts "#{step}: #{rows} rows changed" }
    puts "total: #{report.values.sum} rows changed"
  end

  desc 'List the reciters, styles, riwayat and tafsir works no row records, for editors to review, in a CSV under tmp/'
  task :backfill_manifest, [:path] => :environment do |_task, args|
    path = tmp_path(args[:path], 'catalog-backfill-manifest.csv')
    rows = Catalog::BackfillManifest.write(path)
    puts "#{path}: #{rows.size} missing values, #{rows.count(&:value)} with a proposal"
  end

  desc 'Say what the approved rows of a reviewed backfill manifest would change, one JSON line each with the ' \
       'value before. Dry run by default; store them with catalog:apply_manifest[,apply]'
  task :apply_manifest, [:path, :mode] => :environment do |_task, args|
    dry_run = args[:mode] != 'apply'
    path = tmp_path(args[:path], 'catalog-backfill-manifest.csv')
    result = Catalog::BackfillManifest.apply(path, dry_run:)
    result.changes.each { |change| puts change.to_h.to_json }
    result.skipped.each { |reason| puts "skipped #{reason}" }
    puts "total: #{result.changes.size} values #{dry_run ? 'would be stored (dry run, nothing written)' : 'stored'}"
  end

  desc 'Write the review report (known data errors) to a file under tmp/'
  task :review_report, [:path] => :environment do |_task, args|
    path = tmp_path(args[:path], 'catalog-review-report.md')
    rows = Catalog::ReviewReport.new.write(path)
    puts "#{path}: #{rows} rows"
  end
end
