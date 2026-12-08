# frozen_string_literal: true

require 'clone_helper'
require_relative '../support/download_files'

RSpec.describe CliAuthorizationCode do
  include DownloadFiles
  include ActiveSupport::Testing::TimeHelpers

  let(:user) { create_account }
  let(:verifier) { SecureRandom.urlsafe_base64(48) }
  let(:challenge) { Base64.urlsafe_encode64(OpenSSL::Digest::SHA256.digest(verifier), padding: false) }
  let(:callback) { 'http://127.0.0.1:53682/callback' }

  def build_code(**attributes)
    described_class.new(user:, code_challenge: challenge, code_challenge_method: 'S256', redirect_uri: callback,
                        state: 'spec-state', client_name: 'qul on laptop', **attributes,)
  end

  def errors_of(code)
    code.tap(&:validate).errors.full_messages
  end

  describe 'redirect_uri' do
    it 'accepts the loopback callback on 127.0.0.1 and localhost, on any port' do
      ['http://127.0.0.1:53682/callback', 'http://localhost:53682/callback', 'http://127.0.0.1:1/callback',
       'http://localhost:65535/callback',].each do |uri|
        expect(build_code(redirect_uri: uri)).to be_valid, uri
      end
    end

    it 'rejects every other address' do
      [
        '', 'https://127.0.0.1:53682/callback', 'ftp://127.0.0.1:53682/callback', 'javascript:alert(1)//127.0.0.1',
        'http://127.0.0.1/callback', 'http://127.0.0.1:0/callback', 'http://127.0.0.1:65536/callback',
        'http://127.0.0.1:053682/callback', 'http://127.0.0.1:53682/', 'http://127.0.0.1:53682/callback/',
        'http://127.0.0.1:53682/callbacks', 'http://127.0.0.1:53682/other', 'http://127.0.0.1:53682/callback?x=1',
        'http://127.0.0.1:53682/callback#x', "http://127.0.0.1:53682/callback\n", 'http://example.test:53682/callback',
        'http://qul.tarteel.ai/callback', 'http://127.0.0.1.example.test:53682/callback',
        'http://localhost.example.test:53682/callback', 'http://127.0.0.2:53682/callback', 'http://[::1]:53682/callback',
        'http://0.0.0.0:53682/callback', 'http://LOCALHOST:53682/callback', 'HTTP://127.0.0.1:53682/callback',
        'http://evil.test@127.0.0.1:53682/callback', 'http://127.0.0.1:53682@evil.test/callback',
        'http://127.0.0.1:53682\@evil.test/callback', 'http://127.0.0.1:53682/callback@evil.test',
        '//127.0.0.1:53682/callback', ' http://127.0.0.1:53682/callback',
      ].each do |uri|
        expect(errors_of(build_code(redirect_uri: uri)))
          .to eq(['redirect_uri must be http://127.0.0.1:<port>/callback or http://localhost:<port>/callback']), uri
      end
    end

    it 'is absent in manual mode, which needs no state' do
      code = build_code(redirect_uri: nil, state: nil)

      expect(code).to be_manual
      expect(code).to be_valid
    end

    it 'needs a state with a callback' do
      expect(build_code(state: '')).not_to be_valid
      expect(build_code(state: 'x' * 256)).not_to be_valid
    end
  end

  describe 'PKCE' do
    it 'takes only an S256 challenge' do
      expect(errors_of(build_code(code_challenge_method: 'plain'))).to eq(['code_challenge_method must be S256'])
      expect(errors_of(build_code(code_challenge: verifier)))
        .to eq(['code_challenge must be a base64url SHA-256 (43 characters)'])
    end

    it 'matches the verifier whose SHA-256 is the challenge, and nothing else' do
      code = build_code

      expect(code.verifier_matches?(verifier)).to be(true)
      expect(code.verifier_matches?(SecureRandom.urlsafe_base64(48))).to be(false)
      expect(code.verifier_matches?(challenge)).to be(false)
      expect(code.verifier_matches?('short')).to be(false)
      expect(code.verifier_matches?('')).to be(false)
    end
  end

  describe '#issue!' do
    it 'stores only the digest of the code, for five minutes' do
      record = build_code
      freeze_time do
        code = record.issue!

        expect(code).to match(/\A[A-Za-z0-9_-]{43}\z/)
        expect(record.reload).to have_attributes(code_digest: OpenSSL::Digest::SHA256.hexdigest(code),
                                                 expires_at: 5.minutes.from_now, consumed_at: nil,)
        expect(record.attributes.values.map(&:to_s)).not_to include(code)
      end
    end

    it 'refuses a code beyond the hourly limit' do
      travel_to 61.minutes.ago do
        build_code.issue!
      end
      (described_class::HOURLY_LIMIT - 1).times { build_code.issue! }
      expect(build_code).to be_valid

      build_code.issue!

      expect(build_code).not_to be_valid
      expect { build_code.issue! }.to raise_error(ActiveRecord::RecordInvalid, /at most 30 times an hour/)
      expect(build_code(user: create_account)).to be_valid
    end
  end

  describe '.consume!' do
    let(:record) { build_code }
    let!(:code) { record.issue! }

    it 'returns the code for the right verifier and redirect_uri, once' do
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to eq(record)
      expect(record.reload.consumed_at).to be_present

      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to be_nil
    end

    it 'fails for a wrong verifier, and uses the code up' do
      expect(described_class.consume!(code, code_verifier: SecureRandom.urlsafe_base64(48), redirect_uri: callback))
        .to be_nil
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to be_nil
    end

    it 'fails for another redirect_uri, or none' do
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: 'http://127.0.0.1:1/callback'))
        .to be_nil
      expect(described_class.consume!(build_code.issue!, code_verifier: verifier, redirect_uri: nil)).to be_nil
    end

    it 'fails after five minutes' do
      travel 5.minutes + 1.second do
        expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to be_nil
      end
    end

    it 'fails for an unknown code and for the digest' do
      expect(described_class.consume!("#{code}x", code_verifier: verifier, redirect_uri: callback)).to be_nil
      expect(described_class.consume!(record.code_digest, code_verifier: verifier, redirect_uri: callback)).to be_nil
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to eq(record)
    end

    it 'fails while the user is locked, and uses the code up' do
      user.lock_access!(send_instructions: false)
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to be_nil

      user.unlock_access!
      expect(described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)).to be_nil
      expect(record.reload.consumed_at).to be_present
    end

    it 'takes a manual code without a redirect_uri' do
      manual = build_code(redirect_uri: nil, state: nil)
      manual_code = manual.issue!

      expect(described_class.consume!(build_code(redirect_uri: nil).issue!, code_verifier: verifier,
                                                                            redirect_uri: callback,)).to be_nil
      expect(described_class.consume!(manual_code, code_verifier: verifier, redirect_uri: nil)).to eq(manual)
    end
  end

  # Exchanges racing on separate connections, so these examples commit their rows and delete them afterwards.
  describe '.consume! under concurrent exchanges' do
    self.use_transactional_tests = false

    let!(:record) { build_code }
    let!(:code) { record.issue! }

    after do
      described_class.where(user:).delete_all
      user.delete
    end

    it 'lets exactly one of many concurrent exchanges of a code win' do
      ready = Queue.new
      start = Queue.new
      threads = Array.new(4) do
        Thread.new do
          ActiveRecord::Base.connection_pool.with_connection do
            ready << true
            start.pop
            described_class.consume!(code, code_verifier: verifier, redirect_uri: callback)
          end
        end
      end
      4.times { ready.pop }
      4.times { start << true }

      expect(threads.filter_map(&:value)).to eq([record])
    end
  end

  # Consents racing on separate connections for the last code of the hour; these examples commit their rows.
  describe '#issue! under concurrent consents' do
    self.use_transactional_tests = false

    after do
      described_class.where(user:).delete_all
      user.delete
    end

    it 'issues only one of many concurrent codes at HOURLY_LIMIT - 1' do
      (described_class::HOURLY_LIMIT - 1).times { build_code.issue! }
      ready = Queue.new
      start = Queue.new
      threads = Array.new(4) do
        Thread.new do
          ActiveRecord::Base.connection_pool.with_connection do
            ready << true
            start.pop
            build_code.issue!
          rescue ActiveRecord::RecordInvalid
            nil
          end
        end
      end
      4.times { ready.pop }
      4.times { start << true }

      expect(threads.filter_map(&:value).size).to eq(1)
      expect(described_class.where(user:).count).to eq(described_class::HOURLY_LIMIT)
    end
  end
end
