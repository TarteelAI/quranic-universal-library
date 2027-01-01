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

  it 'says letter, word, ayah or none from the segment rows alone' do
    recitation = surah_recitation('word')
    recitation = surah_recitation('letter') if recitation.id.in?(Audio::LetterTimings::LICENCE_HOLD)
    timing = -> { facts[recitation.resource_content_id].timing }

    sample(recitation).update_all(letter_segments: [[1, 'ٱ', 100, 200]])
    expect(timing.call).to eq('letter')
    sample(recitation).update_all(letter_segments: [])
    expect(timing.call).to eq('word')
    sample(recitation).update_all(segments: [], timestamp_from: 100, timestamp_to: 900)
    expect(timing.call).to eq('ayah')
    sample(recitation).update_all(timestamp_from: 0, timestamp_to: 0)
    expect(timing.call).to eq('none')
    sample(recitation).delete_all
    expect(timing.call).to eq('none')
  end

  it 'counts a recitation whose letter timings are on licence hold as word timed' do
    held = Audio::Recitation.where(id: Audio::LetterTimings::LICENCE_HOLD)
    expect(held.size).to eq(Audio::LetterTimings::LICENCE_HOLD.size)
    held.each { |recitation| sample(recitation).update_all(letter_segments: [[1, 'ٱ', 100, 200]]) }

    expect(described_class.call(held.map(&:resource_content_id)).values.map(&:timing).uniq).to eq(['word'])
  end

  it 'reads the timings with nothing on licence hold' do
    held = Audio::Recitation.find(Audio::LetterTimings::LICENCE_HOLD.first)
    sample(held).update_all(letter_segments: [[1, 'ٱ', 100, 200]])
    stub_const('Audio::LetterTimings::LICENCE_HOLD', [])

    expect(described_class.call([held.resource_content_id]).values.map(&:timing)).to eq(['letter'])
  end

  it 'never offers the letters, which are of the Hafs text, with another riwayah' do
    recitation = surah_recitation('letter')
    resource = published.find { |entry| entry.resource_content_id == recitation.resource_content_id }
    expect(resource.catalog_timing).to eq('letter')

    recitation.update_columns(riwayah_id: Riwayah.find_by!(name: 'Warsh').id)
    Catalog::Derived.reset
    expect(resource.catalog_timing).to eq('word')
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

  it 'joins two packagings where the data links them, or where the reciter has one recording in the style' do
    linked = Recitation.where.not(gapless_recitation_id: nil)
      .where(resource_content_id: published.map(&:resource_content_id)).first
    skip 'needs a linked recording' unless linked

    recording = -> { facts[linked.resource_content_id].recording }
    expect(recording.call).to eq("surah-#{linked.gapless_recitation_id}")
    linked.update_columns(gapless_recitation_id: nil, recitation_style_id: nil)
    expect(recording.call).to eq("ayah-#{linked.id}")
  end

  it 'joins clips without a link to the one gapless recording of their reciter and style, and never picks of two' do
    reciter, style = [Reciter, RecitationStyle].map { |model| model.order(:id).last }
    recordings = Audio::Recitation.where(resource_content_id: published.map(&:resource_content_id))
    first, second = recordings.order(:id).first(2)
    clips = Recitation.find_by!(resource_content_id: published.select(&:catalog_clips_of).map(&:resource_content_id))
    Audio::Recitation.where(reciter:).update_all(reciter_id: nil)
    clips.update_columns(gapless_recitation_id: nil, reciter_id: reciter.id, recitation_style_id: style.id,
                         riwayah_id: nil,)
    first.update_columns(reciter_id: reciter.id, recitation_style_id: style.id)
    recording = -> { facts[clips.resource_content_id].recording }

    expect(recording.call).to eq("surah-#{first.id}")
    hafs, warsh = ['Hafs', 'Warsh'].map { |name| Riwayah.find_by!(name:).id }
    clips.update_columns(riwayah_id: hafs)
    first.update_columns(riwayah_id: warsh)
    expect(recording.call).to eq("ayah-#{clips.id}")
    first.update_columns(riwayah_id: hafs)
    second.update_columns(reciter_id: reciter.id, recitation_style_id: style.id)
    expect(recording.call).to eq("ayah-#{clips.id}")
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
