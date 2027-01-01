# frozen_string_literal: true

require 'clone_helper'

# The timing level and the links of recitations, read from the content database of the clone.
RSpec.describe Catalog::Recitations do
  let(:published) { DownloadableResource.published.where(resource_type: 'recitation').preload(:resource_content).to_a }

  def facts = described_class.call(published.map(&:resource_content_id))

  def surah_recitation(timing)
    Audio::Recitation.where(resource_content_id: published.map(&:resource_content_id)).order(:id)
      .find { |recitation| facts[recitation.resource_content_id].timing == timing }
  end

  def sample(recitation)
    Audio::Segment.where(audio_recitation_id: recitation.id, verse_id: described_class::SAMPLE_VERSE_ID)
  end

  it 'says word, ayah or none from the segment rows alone' do
    recitation = surah_recitation('word')
    timing = -> { facts[recitation.resource_content_id].timing }

    sample(recitation).update_all(segments: [], timestamp_from: 100, timestamp_to: 900)
    expect(timing.call).to eq('ayah')
    sample(recitation).update_all(timestamp_from: 0, timestamp_to: 0)
    expect(timing.call).to eq('none')
    sample(recitation).delete_all
    expect(timing.call).to eq('none')
  end

  it 'reads every recitation in a fixed number of queries' do
    queries = lambda do |ids|
      count = 0
      counter = ->(*, payload) { count += 1 unless payload[:cached] || payload[:name] == 'SCHEMA' }
      ActiveSupport::Notifications.subscribed(counter, 'sql.active_record') { described_class.call(ids) }
      count
    end
    ids = published.map(&:resource_content_id)
    expect(queries.call(ids)).to eq(queries.call(ids.first(1))).and be <= 6
  end

  it 'leaves a blank riwayah blank' do
    recitation = surah_recitation('word')
    recitation.update_columns(riwayah_id: nil)
    expect(facts[recitation.resource_content_id].riwayah).to be_nil
  end

  it 'joins two packagings only where the data links them' do
    linked = Recitation.where.not(gapless_recitation_id: nil)
      .where(resource_content_id: published.map(&:resource_content_id)).first
    skip 'needs a linked recording' unless linked

    recording = -> { facts[linked.resource_content_id].recording }
    expect(recording.call).to eq("surah-#{linked.gapless_recitation_id}")
    linked.update_columns(gapless_recitation_id: nil)
    expect(recording.call).to eq("ayah-#{linked.id}")
  end

  it 'knows another riwayah from Hafs by the slug, and by the old name where the riwayat have none' do
    recitation = surah_recitation('word')
    other = -> { facts[recitation.resource_content_id].other_riwayah }
    hafs, warsh = ['Hafs', 'Warsh'].map { |name| Riwayah.find_by!(name:) }

    { nil => 'Hafs', 'hafs' => "Hafs 'an 'Asim" }.each do |slug, name|
      hafs.update_columns(slug:, name:)
      recitation.update_columns(riwayah_id: hafs.id)
      expect(other.call).to be_nil
      recitation.update_columns(riwayah_id: warsh.id)
      expect(other.call).to eq('Warsh')
    end
  end
end
