# frozen_string_literal: true

require 'clone_helper'

RSpec.describe Ayahs::RecitationAudio do
  let(:verse) { Verse.find_by!(verse_key: '2:189') }
  let(:audio) { described_class.new(verse) }

  describe '#word_times' do
    def times(segments) = audio.word_times(segments).map { |time| [time.position, time.from, time.to] }

    it 'reads every segment shape the audio tables hold' do
      expect(times([[1, 0, 400], [2, 400, 900]])).to eq([[1, 0, 400], [2, 400, 900]])
      expect(times([[0, 1, 0, 400], [1, 2, 400, 900]])).to eq([[1, 0, 400], [2, 400, 900]])
      expect(times([['0', '1', '60', '360']])).to eq([[1, 60, 360]])
    end

    it 'keeps a segment that marks a waqaf' do
      expect(times([[1, 0, 400], [2, 400, 900, { 'waqaf' => true }]])).to eq([[1, 0, 400], [2, 400, 900]])
    end

    it 'skips rows it cannot read' do
      expect(times([nil, [1], 'x', [1, nil, 400]])).to eq([])
    end
  end

  it 'gives the recited words by position, with the text of each word row' do
    rows = Word.where(verse_id: verse.id).reorder(:position).pluck(:position, :text_qpc_hafs)
    expect(audio.ayah_words.map { |word| [word.position, word.text] }).to eq(rows)
  end

  it 'has no ayah audio for a file without a URL' do
    recitation = Recitation.where(id: AudioFile.select(:recitation_id)).first
    content = ResourceContent.find(recitation.resource_content_id)
    allow(content).to receive(:one_ayah?).and_return(true)
    allow(AudioFile).to receive(:find_by).and_return(AudioFile.new(audio_url: nil, url: nil))
    expect(audio.clip(content)).to be_nil
  end

  # A recording with word times for the ayah, in the riwayah given (nil: not recorded).
  def surah_clip(riwayah, section: nil)
    recitation = Audio::Recitation.find(
      Audio::Segment.where(verse_id: verse.id).where('jsonb_array_length(segments) > 0').order(:id)
        .pick(:audio_recitation_id),
    )
    recitation.update_columns(riwayah_id: riwayah&.id, section_id: section&.id)
    clip_of(recitation)
  end

  # The same of an ayah recitation that has its content row to itself.
  def ayah_recitation
    alone = Recitation.group(:resource_content_id).having('count(*) = 1').select(:resource_content_id)
    Recitation.where(resource_content_id: alone).order(:id).find do |recitation|
      AudioFile.where(recitation_id: recitation.id, verse_id: verse.id).pick(:segments).present?
    end
  end

  def ayah_clip(riwayah)
    recitation = ayah_recitation
    recitation.update_columns(riwayah_id: riwayah&.id)
    clip_of(recitation)
  end

  def clip_of(recitation)
    Catalog::Derived.reset
    audio.clip(ResourceContent.find(recitation.resource_content_id))
  end

  def riwayah(name) = Riwayah.find_by!(name:)

  it 'gives no Hafs words, nor their times, with a recording in another riwayah' do
    ['Warsh', 'Qaloun', 'Sousi', 'Douri'].each do |name|
      [surah_clip(riwayah(name)), ayah_clip(riwayah(name))].each do |clip|
        expect(clip).to have_attributes(url: be_present, hafs: false, riwayah: name, words: [], ayah_words: [])
      end
    end
  end

  it 'keeps the words with a recording in Hafs, whatever its row is called, and with one not recorded' do
    riwayah('Hafs').update_columns(slug: 'hafs', name: "Hafs 'an 'Asim")
    hafs = Riwayah.find_by!(slug: 'hafs')
    [[hafs, hafs.name], [nil, nil]].each do |row, name|
      [surah_clip(row), ayah_clip(row)].each do |clip|
        expect(clip).to have_attributes(hafs: true, riwayah: name, words: be_present, ayah_words: be_present)
      end
    end
  end

  it 'gives no words when the recording that plays is in another riwayah than its catalog entry says' do
    recitation = ayah_recitation
    recitation.update_columns(riwayah_id: riwayah('Warsh').id)
    entry = instance_double(DownloadableResource, catalog_riwayah: 'Hafs', catalog_other_riwayah: nil)

    expect(Previews::RecordingRiwayah.of(recitation, entry)).to have_attributes(name: 'Warsh', hafs: false)
    expect(Previews::RecordingRiwayah.of(recitation, nil)).to have_attributes(name: 'Warsh', hafs: false)
  end

  it 'gives no words with a recording filed as not Hafs before its riwayah is recorded' do
    section = Audio::Section.find_by(name: Previews::Recitation::NON_HAFS_SECTION) ||
              Audio::Section.create!(name: Previews::Recitation::NON_HAFS_SECTION)
    expect(surah_clip(nil, section:)).to have_attributes(hafs: false, riwayah: nil, words: [], ayah_words: [])
  end
end
