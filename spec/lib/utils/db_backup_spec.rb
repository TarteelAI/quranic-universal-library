# frozen_string_literal: true

require 'clone_helper'
require 'open3'
require Rails.root.join('lib', 'utils', 'db_backup.rb').to_s

RSpec::Matchers.define :not_include_any do |*values|
  match { |text| values.none? { |value| text.include?(value) } }
end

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

  it 'keeps the connection out of the output, the command and the error' do
    secrets = { host: 'localhost', port: 1, username: 'secret_user', password: 'secret_pass', database: 'secret_db' }
    backup = described_class.new(:cms, secrets)
    command = nil
    allow(Open3).to receive('capture3').and_wrap_original do |run, env, *arguments|
      command = arguments.join(' ')
      run.call(env, *arguments)
    end
    error = nil

    expect do
      backup.run('spec')
    rescue RuntimeError => e
      error = e.message
    end.not_to output.to_stdout_from_any_process

    expect(error).to include('pg_dump of cms failed', '[FILTERED]')
    expect([error, command]).to all(not_include_any('localhost', '127.0.0.1', '::1', 'secret_'))
  end

  it 'removes every connection value from an error' do
    backup = described_class.new(
      :cms,
      { host: 'db.example.test', port: 5432, username: 'owner', password: 'pw1', database: 'main_db' },
    )
    message = 'connection to server at "db.example.test" (192.0.2.7), port 5432 failed: ' \
              'user "owner" database "main_db" pw1'

    expect(backup.send(:redact, message)).to eq(
      'connection to server at "[FILTERED]" ([FILTERED]), port [FILTERED] failed: ' \
      'user "[FILTERED]" database "[FILTERED]" [FILTERED]',
    )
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
