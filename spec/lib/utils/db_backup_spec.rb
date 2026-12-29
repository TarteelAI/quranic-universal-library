# frozen_string_literal: true

require 'clone_helper'
require 'open3'
require Rails.root.join('lib', 'utils', 'db_backup.rb').to_s

RSpec.describe Utils::DbBackup do
  let(:storage) { Dir.mktmpdir }
  let(:config) { ApplicationRecord.connection_db_config.configuration_hash }

  before do
    stub_const("#{described_class}::STORAGE_PATH", storage)
    allow(Rails.env).to receive(:production?).and_return(true)
  end

  after { FileUtils.rm_rf(storage) }

  it 'raises, stores nothing and removes the partial dump when pg_dump fails' do
    backup = described_class.new(:cms, config.merge(database: 'qul_no_such_database'))

    expect { backup.run('spec') }.to raise_error(RuntimeError, /pg_dump/)
    expect(DatabaseBackup.where(tag: 'spec')).to be_empty
    expect(Dir.exist?(storage)).to be(false)
  end

  it 'stores the compressed dump of the database' do
    backup = described_class.new(:cms, config)
    # The structure is enough here; the clone's rows take minutes to dump.
    allow(backup).to(receive(:pg_dump_command).and_wrap_original { |command| command.call.insert(1, '--schema-only') })
    # The bucket is not reachable from a spec.
    allow(DatabaseBackup).to receive(:new).and_wrap_original do |build, **attributes|
      build.call(**attributes).tap do |record|
        allow(record.backup_file).to receive(:attach) { |io:, **| @stored = io.read }
      end
    end

    backup.run('spec')

    dump, = Open3.capture2('bzcat', stdin_data: @stored, binmode: true)
    expect(dump).to include('CREATE TABLE public.database_backups', 'PostgreSQL database dump complete')
    expect(DatabaseBackup.where(tag: 'spec', database_name: 'cms').sole.size).to be_present
    expect(Dir.exist?(storage)).to be(false)
  end
end
