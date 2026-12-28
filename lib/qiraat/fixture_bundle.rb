# frozen_string_literal: true

require 'digest'
require 'fileutils'
require 'json'
require 'pathname'
require_relative 'data_path'

module Qiraat
  # The fixture slice the riwayah specs load (rake qiraat:test_db:fixtures writes it) is kept in
  # the qiraat data folder, not in the repository: QIRAT_DATA_PATH/test-fixtures/<bundle>/.
  # spec/qiraat_fixtures.json names the bundle and the SHA-256 of each of its files, so a
  # change to the slice is a new bundle and a one-line change to that file.
  #
  #   Qiraat::FixtureBundle.fetch!        # the local copy, fetched and checked on first use
  #   Qiraat::FixtureBundle.pack!(dir)    # a new slice: writes the bundle to upload and the lock
  module FixtureBundle
    LOCK = 'spec/qiraat_fixtures.json'
    SOURCE = 'test-fixtures'

    module_function

    def lock(root = Rails.root)
      JSON.parse(Pathname(root).join(LOCK).read)
    end

    # tmp/qiraat/fixtures/<bundle>, with every file of the lock in it. A file that is missing or
    # differs is copied from QIRAT_DATA_PATH (a URL or a local folder) and checked.
    def fetch!(root = Rails.root, env = ENV)
      bundle, files = lock(root).values_at('bundle', 'files')
      dir = Pathname(root).join('tmp', 'qiraat', 'fixtures', bundle)
      files.each do |path, sha|
        dest = dir.join(path)
        fetch_file("#{bundle}/#{path}", dest, sha, env) unless dest.file? && file_digest(dest) == sha
      end
      dir
    end

    def fetch_file(path, dest, sha, env)
      from = DataPath.location(SOURCE, path, env)
      raise "#{dest} is missing: set #{DataPath::ENV_NAME} to the qiraat data folder (#{SOURCE}/#{path})" unless from

      DataPath.copy(from, dest.to_s)
      got = file_digest(dest)
      return if got == sha

      dest.delete
      raise "#{from}: SHA-256 #{got}, expected #{sha} (#{LOCK})"
    end

    # Names the slice in dir by its contents, copies it to tmp/qiraat/data/test-fixtures/<bundle>
    # (the copy to upload) and to the fetch! cache, and writes the lock. Returns the upload copy.
    def pack!(dir, root = Rails.root)
      files = digests(Pathname(dir))
      bundle = Digest::SHA256.hexdigest(files.map { |path, sha| "#{path}\0#{sha}\n" }.join)[0, 12]
      tmp = Pathname(root).join('tmp', 'qiraat')
      out = tmp.join('data', SOURCE, bundle)
      [out, tmp.join('fixtures', bundle)].each { |to| replace(dir, to) }
      Pathname(root).join(LOCK).write("#{JSON.pretty_generate('bundle' => bundle, 'files' => files)}\n")
      out
    end

    def digests(dir)
      dir.glob('**/*').select(&:file?).sort.to_h { |f| [f.relative_path_from(dir).to_s, file_digest(f)] }
    end

    def replace(from, to)
      FileUtils.rm_rf(to)
      FileUtils.mkdir_p(to.dirname)
      FileUtils.cp_r(from, to)
    end

    def file_digest(path)
      Digest::SHA256.file(path).hexdigest
    end
  end
end
