# frozen_string_literal: true

require 'clone_helper'
require 'tmpdir'

RSpec.describe MaintenanceMode, type: :request do
  # What a process started after the change would see: a store with nothing remembered.
  def fresh_store(**)
    MaintenanceMode::Store.new(**)
  end

  def window_queries(&)
    queries = []
    counter = lambda do |*, payload|
      queries << payload[:sql] if payload[:sql].include?('maintenance_windows') && payload[:name] != 'SCHEMA'
    end
    ActiveSupport::Notifications.subscribed(counter, 'sql.active_record', &)
    queries
  end

  around do |example|
    original = ENV.fetch('MAINTENANCE_FLAG_PATH', nil)
    Dir.mktmpdir do |dir|
      ENV['MAINTENANCE_FLAG_PATH'] = File.join(dir, 'qul')
      described_class.reset_cache!
      example.run
    end
  ensure
    ENV['MAINTENANCE_FLAG_PATH'] = original
    described_class.reset_cache!
  end

  it 'is off when there is no row and no flag file' do
    expect(described_class).to be_off

    get '/health'

    expect(response).to have_http_status(:ok)
    expect(response.parsed_body).to include('maintenance' => false)
  end

  describe '.on!' do
    it 'stores the window, so a process started later is under maintenance too' do
      described_class.on!(minutes: 30, message: 'Upgrading the database')

      expect(MaintenanceWindow.count).to eq(1)
      expect(fresh_store).to be_on
      expect(fresh_store.status).to include('message' => 'Upgrading the database')
      expect(Time.zone.parse(fresh_store.status['eta'])).to be_within(5.seconds).of(30.minutes.from_now)
    end

    it 'keeps one row when it is called again' do
      described_class.on!(message: 'First')
      described_class.on!(message: 'Second')

      expect(MaintenanceWindow.pluck(:message)).to eq(['Second'])
      expect(described_class.message).to eq('Second')
    end

    it 'stores no token unless one is given, so the usual bypass token keeps working' do
      usual = described_class.bypass_token
      described_class.on!

      expect(MaintenanceWindow.last.token).to be_nil
      expect(described_class.bypass_token).to eq(usual)

      described_class.on!(token: 'only-this-window')

      expect(described_class.bypass?('only-this-window')).to be(true)
      expect(described_class.bypass?(usual)).to be(false)
    end
  end

  describe '.off!' do
    it 'removes the row and the flag file' do
      described_class.on!
      FileUtils.mkdir_p(File.dirname(described_class.flag_path))
      File.write(described_class.flag_path, '{}')

      described_class.off!

      expect(MaintenanceWindow.count).to eq(0)
      expect(File.exist?(described_class.flag_path)).to be(false)
      expect(described_class).to be_off
      expect(fresh_store).not_to be_on
    end
  end

  describe 'requests while it is on' do
    before { described_class.on!(minutes: 10, message: 'Back soon') }

    it 'answers pages with the maintenance page and a 503' do
      get '/resources'

      expect(response).to have_http_status(:service_unavailable)
      expect(response.headers['retry-after'].to_i).to be_between(60, 600)
      expect(response.body).to include('maintenance')
    end

    it 'reports the window on the health check' do
      get '/health'

      expect(response).to have_http_status(:service_unavailable)
      expect(response.parsed_body).to include('maintenance' => true, 'message' => 'Back soon')
      expect(response.parsed_body['eta']).to be_present
    end

    it 'lets a request with the bypass token through' do
      get '/resources', headers: { 'X-QUL-Maintenance' => described_class.bypass_token }

      expect(response).to have_http_status(:ok)
    end
  end

  describe 'how often the database is asked' do
    it 'asks once for many requests, on or off' do
      described_class.reset_cache!
      queries = window_queries { 5.times { get '/health' } }
      expect(queries.size).to eq(1)

      described_class.on!
      expect(window_queries { 5.times { get '/health' } }).to be_empty
    end

    it 'sees a change made by another process once the remembered answer is older than the TTL' do
      store = fresh_store(ttl: 5)
      clock = 100.0
      allow(store).to receive(:now) { clock }
      expect(store).not_to be_on

      MaintenanceWindow.create!(started_at: Time.current)
      clock += 4.9
      expect(store).not_to be_on

      clock += 0.2
      expect(store).to be_on

      MaintenanceWindow.delete_all
      clock += 5
      expect(store).not_to be_on
    end
  end

  describe 'when the state cannot be read' do
    it 'keeps the last answer' do
      store = fresh_store(ttl: 0)
      MaintenanceWindow.create!(started_at: Time.current, message: 'Known')
      expect(store).to be_on

      allow(MaintenanceWindow).to receive(:order).and_raise(ActiveRecord::ConnectionNotEstablished)

      expect(store).to be_on
      expect(store.status).to include('message' => 'Known')
    end

    it 'treats the site as live when it never had an answer' do
      allow(MaintenanceWindow).to receive(:order).and_raise(ActiveRecord::StatementInvalid)

      expect(fresh_store).not_to be_on
    end
  end

  describe 'the flag file' do
    it 'turns maintenance on for this container without a row' do
      FileUtils.mkdir_p(File.dirname(described_class.flag_path))
      File.write(described_class.flag_path, { message: 'From the file' }.to_json)

      expect(window_queries { expect(described_class).to be_on }).to be_empty
      expect(described_class.message).to eq('From the file')
      expect(MaintenanceWindow.count).to eq(0)
    end
  end
end
