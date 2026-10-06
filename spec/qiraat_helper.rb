# frozen_string_literal: true

# Boots Rails for the riwayah specs (the files that require this helper).
#
# They run against a small Quran database, not the snapshot clone: the schema of
# db/quran_structure.sql filled with the fixture slice that spec/qiraat_fixtures.json names
# (QiraatFixtures, fetched from QIRAT_DATA_PATH on first use). The CMS side is still the
# test clone that clone_helper checks.
#
#   bin/qiraat-spec --prepare   # (re)create the qiraat test database, then run them
#   bin/qiraat-spec             # run every riwayah spec
#
# In any other run (bundle exec rspec, bin/gate) the Quran database is the clone,
# so the riwayah examples are skipped rather than run against the wrong data.
QIRAAT_SPECS = ENV['QUL_QIRAAT_SPECS'] == '1'
QIRAAT_SPEC_DB = ENV.fetch('QUL_QIRAAT_TEST_DB_NAME', 'qul_quran_qiraat_test')

# Set before clone_helper loads .env.test.local, which does not override it.
ENV['QUL_QURAN_CONTENT_TEST_DB_NAME'] = QIRAAT_SPEC_DB if QIRAAT_SPECS

require 'clone_helper'

if QIRAAT_SPECS
  Rails.root.glob('spec/support/**/*.rb').sort_by(&:to_s).each { |f| require f }

  RSpec.configure do |config|
    config.before(:suite) { QiraatFixtures.load! }
  end
else
  # Riwayah spec files are known by the require at their top.
  QIRAAT_SPEC_FILES = Hash.new do |files, path|
    files[path] = path.to_s.end_with?('_spec.rb') && File.file?(path) &&
                  File.foreach(path).first(5).any? { |line| line.start_with?("require 'qiraat_helper'") }
  end

  RSpec.configure do |config|
    config.define_derived_metadata do |meta|
      meta[:skip] ||= 'riwayah spec: run it with bin/qiraat-spec' if QIRAAT_SPEC_FILES[meta[:absolute_file_path]]
    end
  end
end
