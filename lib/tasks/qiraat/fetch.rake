# Fetch the upstream data the riwayah import tasks read, at pinned versions.
#
#   rake qiraat:fetch            # download every file in config/qiraat_sources.yml
#                                # into tmp/qiraat/upstream/ and verify its SHA-256
#   rake qiraat:fetch[quran-text] # one source only
#   rake "qiraat:fetch[quran-text/data/catalog.json]" # one file only
#   rake qiraat:pin              # download and WRITE the SHA-256 of each file back
#                                # into the YAML (used once when bumping a version)
#   rake "qiraat:mirror[/path/to/folder]" # copy every verified file to the folder
#                                # as <source>/<path>: what QIRAT_DATA_PATH names
#
# QIRAT_DATA_PATH (Qiraat::DataPath) is a URL or a local folder holding that
# copy. When it is set, every file comes from there; unset, from the upstream
# URL below. A source with on_demand: true is fetched only when named, by
# source or by file, as the task that reads it does.
#
# Files are skipped when already present with the right checksum, so the task
# is cheap to re-run. A checksum mismatch aborts: the upstream file changed
# under the pinned reference, and the import must not run on it unverified.
require 'digest'
require 'fileutils'
require 'open-uri'
require 'yaml'
require_relative '../../qiraat/data_path'

namespace :qiraat do
  SOURCES_PATH = Rails.root.join('config', 'qiraat_sources.yml')
  UPSTREAM_DIR = Rails.root.join('tmp', 'qiraat', 'upstream')

  def qiraat_sources
    YAML.safe_load(File.read(SOURCES_PATH), aliases: true)
  end

  def qiraat_sha256(path)
    Digest::SHA256.file(path).hexdigest
  end

  def qiraat_download(url, dest)
    Qiraat::DataPath.copy(url, dest)
  end

  # QIRAT_DATA_PATH's copy when it is set, else the file's upstream URL.
  def qiraat_file_url(key, src, file)
    Qiraat::DataPath.location(key, file['path']) ||
      file['url'] ||
      (src['base_url'].sub('{ref}', src['ref'].to_s) +
       file['path'].split('/').map { |s| URI::DEFAULT_PARSER.escape(s) }.join('/'))
  end

  # Yields [source_key, source, file_entry, local_path, url] for every file.
  # only is a source key or <source>/<path>; on-demand sources need it.
  def qiraat_each_file(only = nil, on_demand: false)
    only_key, only_path = only&.split('/', 2)
    qiraat_sources['sources'].each do |key, src|
      next unless only_key ? key == only_key : (on_demand || !src['on_demand'])

      next unless src['files'] # quran-svg is a sparse clone (rake qiraat:svg:fetch), not a file list

      src['files'].each do |file|
        next if only_path && file['path'] != only_path

        yield key, src, file, UPSTREAM_DIR.join(key, file['path']), qiraat_file_url(key, src, file)
      end
    end
  end

  desc 'Download pinned upstream data into tmp/qiraat/upstream and verify checksums'
  task :fetch, [:only] => :environment do |_t, args|
    ok = 0
    bad = []
    qiraat_each_file(args[:only]) do |key, _src, file, local, url|
      expected = file['sha256']
      if File.exist?(local) && expected && qiraat_sha256(local) == expected
        ok += 1
        next
      end
      puts "fetch #{key}/#{file['path']}"
      qiraat_download(url, local)
      actual = qiraat_sha256(local)
      if expected.nil?
        bad << "#{key}/#{file['path']}: no sha256 pinned (run rake qiraat:pin)"
      elsif actual != expected
        bad << "#{key}/#{file['path']}: sha256 #{actual} != pinned #{expected}"
      else
        ok += 1
      end
    end
    puts "#{ok} file(s) verified"
    abort("Checksum problems:\n  " + bad.join("\n  ")) if bad.any?
  end

  desc 'Download upstream data and write each file SHA-256 into config/qiraat_sources.yml'
  task :pin, [:only] => :environment do |_t, args|
    data = qiraat_sources
    qiraat_each_file(args[:only]) do |key, _src, file, local, url|
      qiraat_download(url, local) unless File.exist?(local)
      sha = qiraat_sha256(local)
      entry = (data['sources'][key]['files'] || []).find { |f| f['path'] == file['path'] }
      entry['sha256'] = sha
      entry['size_bytes'] = File.size(local)
      puts "#{key}/#{file['path']} #{sha[0, 12]} #{File.size(local)}"
    end
    header = File.read(SOURCES_PATH).lines.take_while { |l| l.start_with?("#") }.join
    File.write(SOURCES_PATH, header + data.to_yaml.sub(/\A---\n/, ""))
    puts "wrote #{SOURCES_PATH}"
  end

  desc 'Copy every verified upstream file to a folder as <source>/<path>, the layout QIRAT_DATA_PATH names'
  task :mirror, [:dir] => :environment do |_t, args|
    dir = args[:dir] or abort 'usage: rake "qiraat:mirror[/path/to/folder]"'
    copied = 0
    missing = []
    qiraat_each_file(nil, on_demand: true) do |key, _src, file, local, _url|
      if !File.exist?(local) || qiraat_sha256(local) != file['sha256']
        missing << "#{key}/#{file['path']}"
        next
      end
      dest = File.join(dir, key, file['path'])
      next if File.exist?(dest) && File.size(dest) == File.size(local) && qiraat_sha256(dest) == file['sha256']

      FileUtils.mkdir_p(File.dirname(dest))
      FileUtils.rm_f(dest)
      begin
        FileUtils.ln(local, dest) # a hard link when on the same disk
      rescue SystemCallError
        FileUtils.cp(local, dest)
      end
      copied += 1
    end
    puts "#{copied} file(s) copied to #{dir}"
    abort("Not fetched or not verified (rake qiraat:fetch[<source>]):\n  #{missing.join("\n  ")}") if missing.any?
  end
end
