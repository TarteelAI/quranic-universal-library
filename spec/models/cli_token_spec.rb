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

  it "clears the user's tokens that stopped working over 30 days ago when it issues one" do
    old = travel_to(31.days.ago) { described_class.issue!(user:, name: 'revoked').first.tap(&:revoke!) }
    expired = travel_to(14.months.ago) { described_class.issue!(user:, name: 'expired').first }
    recent = described_class.issue!(user:, name: 'recent').first.tap(&:revoke!)
    someone_elses = travel_to(14.months.ago) { described_class.issue!(user: create_account, name: 'other').first }

    issued = described_class.issue!(user:, name: 'new').first

    expect(described_class.where(user:)).to contain_exactly(recent, issued)
    expect(described_class.exists?(old.id) || described_class.exists?(expired.id)).to be(false)
    expect(described_class.exists?(someone_elses.id)).to be(true)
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

    it 'finds an active token, records its use, and throttles last_used_at updates' do
      first_use = Time.current.change(usec: 0)
      travel_to(first_use) do
        expect(described_class.authenticate(token)).to eq(record)
        expect(record.reload.last_used_at).to eq(first_use)
      end

      travel_to(first_use + 2.minutes) do
        expect(described_class.authenticate(token)).to eq(record)
        expect(record.reload.last_used_at).to eq(first_use)
      end

      travel_to(first_use + 6.minutes) do
        expect(described_class.authenticate(token)).to eq(record)
        expect(record.reload.last_used_at).to eq(first_use + 6.minutes)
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

    it 'rejects the token of a user who cannot sign in' do
      user.update_columns(confirmed_at: nil)

      expect(described_class.authenticate(token)).to be_nil
    end

    it 'rejects an unknown token, its digest and its prefix' do
      expect(described_class.authenticate("#{token}x")).to be_nil
      expect(described_class.authenticate(record.token_digest)).to be_nil
      expect(described_class.authenticate(record.token_prefix)).to be_nil
      expect(described_class.authenticate('')).to be_nil
    end
  end

  describe 'a password change' do
    let!(:token) { described_class.issue!(user:, name: 'qul').last }

    it "revokes the user's tokens and unused codes, and no one else's" do
      other = described_class.issue!(user: create_account, name: 'qul').last
      code = CliAuthorizationCode.new(user:, code_challenge: 'a' * 43, code_challenge_method: 'S256')
      code.issue!

      user.reset_password('another-password', 'another-password')

      expect(described_class.authenticate(token)).to be_nil
      expect(code.reload.consumed_at).to be_present
      expect(described_class.authenticate(other)).to be_present
    end

    it 'is the only account change that revokes them' do
      user.update!(first_name: 'Renamed')

      expect(described_class.authenticate(token)).to be_present
    end
  end
end
