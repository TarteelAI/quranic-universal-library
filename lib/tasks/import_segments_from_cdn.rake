# frozen_string_literal: true

# Imports exported segment databases (segments-<recitation id>.db, the sqlite
# "timings" export) from a zip on a CDN, without going through the CMS upload
# form, which is slow for files this size. The recitation ids come from the
# file names in the zip.
#
# Uses the same importer as the CMS "Upload segments" action
# (AudioSegment::SurahBySurah.import), so the result is identical. Like that
# action, letter timings are only replaced where the file has them, and a
# recitation whose segments are locked is skipped.
#
# Each recitation's current segments are exported to a sqlite backup first,
# in the same format, so a bad import can be undone by importing the backup.
#
#   bin/rails segments:import_from_cdn URL=https://cdn.example.com/qul-segments-import.zip
#
# Options (environment variables):
#   URL              the zip (required). Also accepted: a local .zip, or a local directory
#                    or base URL holding the segments-<id>.db files themselves (then IDS,
#                    or the Tarteel recitations, say which to fetch).
#   IDS              only these recitation ids, comma separated. Default: every
#                    segments-<id>.db in the zip.
#   REMOVE_EXISTING  1 deletes the recitation's segments before importing (default: update in place,
#                    keeping letter timings the file does not have).
#   FORCE            1 imports into recitations whose segments are locked.
#   DRY_RUN          1 downloads and checks the files, then stops.
#   SKIP_BACKUP      1 skips the backup export.
namespace :segments do
  desc "Import segments-<id>.db files from a zip on a CDN (URL=.../qul-segments-import.zip)"
  task import_from_cdn: :environment do
    require "open-uri"
    require "sqlite3"
    require "zip"

    base_url = (ENV["URL"].presence || ENV["BASE_URL"]).to_s.strip.delete_suffix("/")
    abort "Set URL to the zip of segments-<id>.db files." if base_url.blank?

    only_ids = ENV["IDS"].to_s.split(",").map(&:strip).reject(&:blank?).map(&:to_i).presence
    file_pattern = /\Asegments-(\d+)\.db\z/

    remove_existing = ENV["REMOVE_EXISTING"] == "1"
    force = ENV["FORCE"] == "1"
    dry_run = ENV["DRY_RUN"] == "1"
    skip_backup = ENV["SKIP_BACKUP"] == "1"

    stamp = Time.current.utc.strftime("%Y%m%dT%H%M%SZ")
    download_dir = Rails.root.join("tmp", "segments_import", stamp)
    backup_dir = Rails.root.join("tmp", "segments_import", stamp, "backup")
    FileUtils.mkdir_p(download_dir)

    # The zip: downloaded (or copied) once, and only entries named
    # segments-<id>.db are extracted, flat into the download directory. That
    # skips macOS's __MACOSX/._segments-1.db copies and any entry whose path
    # tries to leave the directory.
    zip_mode = base_url.downcase.split("?").first.end_with?(".zip")
    extracted = {}
    if zip_mode
      zip_path = download_dir.join("segments.zip")
      if File.exist?(base_url)
        FileUtils.cp(base_url, zip_path)
      else
        puts "Downloading #{base_url}"
        separator = base_url.include?("?") ? "&" : "?"
        URI.open("#{base_url}#{separator}v=#{stamp}", "rb", read_timeout: 600, open_timeout: 30) do |remote|
          File.open(zip_path, "wb") { |file| IO.copy_stream(remote, file) }
        end
      end
      puts "  #{(File.size(zip_path) / 1_048_576.0).round(1)} MB"

      Zip::File.open(zip_path.to_s) do |zip|
        zip.each do |entry|
          next unless entry.file?

          name = File.basename(entry.name)
          match = name.match(file_pattern)
          next unless match

          dest = download_dir.join(name)
          File.open(dest, "wb") { |file| IO.copy_stream(entry.get_input_stream, file) }
          extracted[match[1].to_i] = dest
        end
      end
      FileUtils.rm_f(zip_path)
      abort "No segments-<id>.db files in the zip." if extracted.empty?
    end

    ids =
      if zip_mode
        extracted.keys.sort
      elsif only_ids
        only_ids
      else
        tarteel_tag_id = 4
        Audio::Recitation
          .where(resource_content_id: ResourceTag.where(tag_id: tarteel_tag_id).select(:resource_id))
          .order(:id).pluck(:id)
      end
    if zip_mode && only_ids
      missing = only_ids - ids
      puts "Not in the zip: #{missing.join(', ')}" if missing.any?
      ids &= only_ids
    end
    abort "No recitations to import." if ids.empty?

    fetch = lambda do |id|
      return extracted[id] if zip_mode

      source = "#{base_url}/segments-#{id}.db"
      dest = download_dir.join("segments-#{id}.db")

      if File.directory?(base_url)
        return nil unless File.exist?(source)

        FileUtils.cp(source, dest)
      else
        # Cache-busting query: a CDN may still hold an earlier upload of the same name.
        URI.open("#{source}?v=#{stamp}", "rb", read_timeout: 300, open_timeout: 30) do |remote|
          File.open(dest, "wb") { |file| IO.copy_stream(remote, file) }
        end
      end
      dest
    rescue OpenURI::HTTPError => e
      raise unless e.io.status.first.to_s == "404"

      nil
    end

    # Rows, ayahs with words, ayahs with letters; raises on a file that is not a timings export.
    inspect_db = lambda do |path|
      db = SQLite3::Database.new(path.to_s, readonly: true)
      tables = db.execute("SELECT name FROM sqlite_master WHERE type = 'table'").flatten
      raise "no 'timings' table (found: #{tables.join(', ').presence || 'none'})" unless tables.include?("timings")

      rows, with_words, with_letters = db.get_first_row(<<~SQL)
        SELECT COUNT(*),
               SUM(CASE WHEN words IS NOT NULL AND words NOT IN ('', '[]') THEN 1 ELSE 0 END),
               SUM(CASE WHEN letter_segments IS NOT NULL AND letter_segments NOT IN ('', '[]') THEN 1 ELSE 0 END)
        FROM timings
      SQL
      { rows: rows.to_i, words: with_words.to_i, letters: with_letters.to_i }
    ensure
      db&.close
    end

    puts "Importing #{ids.size} recitation(s) from #{base_url}"
    puts "  mode: #{remove_existing ? 'replace (existing segments deleted first)' : 'update in place'}" \
         "#{dry_run ? ', DRY RUN' : ''}"

    summary = []
    ids.each do |id|
      recitation = Audio::Recitation.find_by(id: id)
      unless recitation
        summary << [id, "skipped", "no such recitation"]
        next
      end

      label = "##{id} #{recitation.name}"
      if recitation.segment_locked? && !force
        summary << [id, "skipped", "segments are locked (FORCE=1 to import anyway)"]
        puts "#{label}: locked, skipped"
        next
      end

      begin
        path = fetch.call(id)
        unless path
          summary << [id, "skipped", "no segments-#{id}.db at #{base_url}"]
          puts "#{label}: no file, skipped"
          next
        end

        stats = inspect_db.call(path)
        size_mb = (File.size(path) / 1_048_576.0).round(1)
        puts "#{label}: #{size_mb} MB, #{stats[:rows]} rows, #{stats[:words]} with words, #{stats[:letters]} with letters"
        if stats[:words].zero?
          summary << [id, "skipped", "file has no word timings"]
          next
        end
        if dry_run
          summary << [id, "checked", "#{stats[:words]} ayahs with words, #{stats[:letters]} with letters"]
          next
        end

        unless skip_backup
          FileUtils.mkdir_p(backup_dir)
          exported = AudioSegment::SurahBySurah.new(recitation).export("db")
          FileUtils.mv(exported, backup_dir.join("segments-#{id}.db"))
        end

        before = Audio::Segment.where(audio_recitation_id: id).count
        started = Time.current
        AudioSegment::SurahBySurah.import(recitation_id: id, file_path: path.to_s, remove_existing: remove_existing)
        after = Audio::Segment.where(audio_recitation_id: id).count

        summary << [id, "imported", "#{before} -> #{after} segments in #{(Time.current - started).round}s"]
        puts "  imported: #{before} -> #{after} segments"
      rescue StandardError => e
        summary << [id, "failed", "#{e.class}: #{e.message.lines.first&.strip}"]
        puts "  FAILED: #{e.class}: #{e.message.lines.first&.strip}"
      end
    end

    puts
    puts "Summary"
    summary.each { |id, status, note| puts format("  %-6s %-9s %s", id, status, note) }
    puts "Backups of the previous segments: #{backup_dir}" if File.directory?(backup_dir)
    puts "Downloads: #{download_dir}"
    exit(1) if summary.any? { |_id, status, _note| status == "failed" }
  end
end
