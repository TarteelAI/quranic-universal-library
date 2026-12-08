# frozen_string_literal: true

require 'clone_helper'
require_relative '../support/download_files'

RSpec.describe CliToken do
  include DownloadFiles
  include ActiveSupport::Testing::TimeHelpers

  let(:user) { create_account }

  describe '.issue!' do
    it 'stores only the SHA-256 digest and a non-secret prefix, and returns the token once' do
      record, token = described_class.issue!(user:, name: 'qul on laptop')

      expect(token).to match(/\Aqul_[1-9A-HJ-NP-Za-km-z]{40}\z/)
      expect(record.reload).to have_attributes(
        user:, name: 'qul on laptop', scopes: ['read'], token_digest: OpenSSL::Digest::SHA256.hexdigest(token),
        token_prefix: token[0, 12], revoked_at: nil, last_used_at: nil,
      )
      expect(record.expires_at).to be_within(1.minute).of(1.year.from_now)
      expect(record.attributes.values.map(&:to_s)).not_to include(token)
    end

    it 'refuses a token beyond the active limit, and counts only active tokens' do
      (described_class::ACTIVE_LIMIT - 2).times { described_class.issue!(user:, name: 'qul') }
      described_class.issue!(user:, name: 'qul').first.revoke!
      described_class.issue!(user:, name: 'qul').first.update!(expires_at: 1.minute.ago)
      described_class.issue!(user:, name: 'qul')
      described_class.issue!(user:, name: 'qul')

      expect { described_class.issue!(user:, name: 'qul') }
        .to raise_error(ActiveRecord::RecordInvalid, /20 active CLI tokens/)
      expect(described_class.active.where(user:).count).to eq(described_class::ACTIVE_LIMIT)
      expect { described_class.issue!(user: create_account, name: 'qul') }.not_to raise_error
    end
  end

  describe '#revoke!' do
    let(:record) { described_class.issue!(user:, name: 'qul').first }

    it 'revokes an active token once, and reports whether this call revoked it' do
      freeze_time do
        expect(record.revoke!).to be(true)
        expect(record.revoked_at).to eq(Time.current)
        expect(record.reload.revoked_at).to eq(Time.current)
      end

      travel 1.minute do
        expect(record.revoke!).to be(false)
        expect(record.reload.revoked_at).to be < Time.current
      end
    end

    it 'leaves an expired token as it is' do
      record.update!(expires_at: 1.second.ago)

      expect(record.revoke!).to be(false)
      expect(record.reload.revoked_at).to be_nil
    end
  end

  describe '.authenticate' do
    let!(:issued) { described_class.issue!(user:, name: 'qul') }
    let(:record) { issued.first }
    let(:token) { issued.last }

    it 'finds an active token and records its use' do
      freeze_time do
        expect(described_class.authenticate(token)).to eq(record)
        expect(record.reload.last_used_at).to eq(Time.current)
      end
    end

    it 'rejects a revoked token' do
      record.revoke!

      expect(described_class.authenticate(token)).to be_nil
    end

    it 'rejects an expired token' do
      record.update!(expires_at: 1.second.ago)

      expect(described_class.authenticate(token)).to be_nil
    end

    it 'rejects the token of a locked user' do
      user.lock_access!(send_instructions: false)

      expect(described_class.authenticate(token)).to be_nil
      expect(record.reload.last_used_at).to be_nil
    end

    it 'accepts a token without an expiry' do
      record.update!(expires_at: nil)

      expect(described_class.authenticate(token)).to eq(record)
    end

    it 'rejects an unknown token, its digest and its prefix' do
      expect(described_class.authenticate("#{token}x")).to be_nil
      expect(described_class.authenticate(record.token_digest)).to be_nil
      expect(described_class.authenticate(record.token_prefix)).to be_nil
      expect(described_class.authenticate('')).to be_nil
    end
  end

  # Issues racing on separate connections for the last active slot; these examples commit their rows.
  describe '.issue! under concurrent exchanges' do
    self.use_transactional_tests = false

    after do
      described_class.where(user:).delete_all
      user.delete
    end

    it 'issues only one of many concurrent tokens at ACTIVE_LIMIT - 1' do
      (described_class::ACTIVE_LIMIT - 1).times { described_class.issue!(user:, name: 'qul') }
      ready = Queue.new
      start = Queue.new
      threads = Array.new(4) do
        Thread.new do
          ActiveRecord::Base.connection_pool.with_connection do
            ready << true
            start.pop
            described_class.issue!(user:, name: 'qul').first
          rescue ActiveRecord::RecordInvalid
            nil
          end
        end
      end
      4.times { ready.pop }
      4.times { start << true }

      expect(threads.filter_map(&:value).size).to eq(1)
      expect(described_class.active.where(user:).count).to eq(described_class::ACTIVE_LIMIT)
    end
  end
end
