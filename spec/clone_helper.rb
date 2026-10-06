# frozen_string_literal: true

# Boots Rails for specs that run against clones of the local snapshot (bin/snapshot-clones).
# Unlike the generated rails_helper it never loads, checks or migrates the schema: the
# clones are the schema. It refuses to run against a database that is not a clone.
ENV['RAILS_ENV'] = 'test'
require_relative '../config/boot'
require 'dotenv'
# dotenv loads nothing in test; the clone connection lives in this file.
Dotenv.load(File.expand_path('../.env.test.local', __dir__))
require_relative '../config/environment'
require 'rspec/rails'
require 'inertia_rails/rspec'
require_relative 'support/ssr_server'
require_relative 'support/catalog_resources'

RSpec.configure do |config|
  config.before(:suite) do
    [ApplicationRecord, QulQuranRecord].each do |model|
      connection = model.connection
      next if SnapshotClone.clone?(connection)
      # The riwayah specs run on their own small Quran database (spec/qiraat_helper.rb).
      next if model == QulQuranRecord && defined?(QIRAAT_SPECS) && QIRAAT_SPECS &&
              connection.current_database == QIRAAT_SPEC_DB

      abort "#{connection.current_database} is not a snapshot clone. Run bin/snapshot-clones first."
    end
  end

  config.use_transactional_fixtures = true

  # The catalog fields are computed once per request (Catalog::Derived); an example starts with none.
  config.before { Catalog::Derived.reset }
  config.filter_rails_from_backtrace!

  # config/initializers/hosts.rb limits the allowed hosts in every environment.
  config.before(type: :request) { host! 'localhost' }

  # No request spec calls GitHub: the repository has no contributors unless an example lists them.
  config.before(type: :request) { allow(GithubService).to receive(:fetch_contributors).and_return([]) }

  # Every request spec comes from one address, so an example starts with no request counted by `rate_limit`.
  config.before(type: :request) { RateLimits::STORE.clear }

  # The page group setting (PageGroups) for one example group: `page_groups: %w[catalog]` serves
  # the catalog with the new pages, `page_groups: []` serves every group with the old views.
  config.around(:example, :page_groups) do |example|
    original = ENV.fetch('QUL_PAGE_GROUPS', nil)
    ENV['QUL_PAGE_GROUPS'] = Array(example.metadata[:page_groups]).join(',')
    example.run
  ensure
    ENV['QUL_PAGE_GROUPS'] = original
  end

  # The download mode setting (DownloadMode) for one example group: `download_mode: 'public'`.
  config.around(:example, :download_mode) do |example|
    original = ENV.fetch('QUL_DOWNLOAD_MODE', nil)
    ENV['QUL_DOWNLOAD_MODE'] = example.metadata[:download_mode]
    example.run
  ensure
    ENV['QUL_DOWNLOAD_MODE'] = original
  end
end
