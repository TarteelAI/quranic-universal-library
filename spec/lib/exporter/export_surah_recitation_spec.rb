# frozen_string_literal: true

require 'clone_helper'

# The letter timing files of a surah recitation: who gets them, and what they leave out.
RSpec.describe Exporter::ExportSurahRecitation do
  let(:letters) { [[1, 'بِ', 0, 90]] }
  let(:base_path) { Dir.mktmpdir('recitation-export') }

  after { FileUtils.rm_rf(base_path) }

  def exporter(recitation)
    described_class.new(recitation:, base_path:)
  end

  def exported(recitation)
    JSON.parse(File.read("#{exporter(recitation).export_letter_segments_json}/letter_segments.json"))
  end

  # A recitation with segments whose only letters are in the ayahs given.
  def recitation_with_letters(*verse_keys, id: nil)
    id ||= Audio::Segment.where(verse_key: '1:1').where.not(audio_recitation_id: Audio::LetterTimings::LICENCE_HOLD)
      .order(:audio_recitation_id).pick(:audio_recitation_id)
    segments = Audio::Segment.where(audio_recitation_id: id)
    segments.update_all(letter_segments: [])
    segments.where(verse_key: verse_keys).update_all(letter_segments: letters)
    Audio::Recitation.find(id)
  end

  it 'finds the letters of a recitation that has none for 1:1' do
    recitation = recitation_with_letters('1:2', '2:5')

    expect(exporter(recitation).letter_segments?).to be(true)
    expect(exported(recitation).slice('1:1', '1:2').transform_values { |ayah| ayah['segments'] })
      .to eq('1:1' => [], '1:2' => letters)
    expect(exporter(recitation_with_letters).letter_segments?).to be(false)
  end

  it 'exports no letters of a recitation on licence hold' do
    Audio::LetterTimings::LICENCE_HOLD.each do |id|
      expect(exporter(recitation_with_letters('1:1', '1:2', id:)).letter_segments?).to be(false)
    end
  end

  it 'leaves the letters of a surah that does not match the audio empty' do
    id, (surah,) = Audio::LetterTimings::MISTIMED_SURAHS.first
    recitation = recitation_with_letters('1:1', "#{surah}:1", id:)

    expect(exported(recitation).slice('1:1', "#{surah}:1").transform_values { |ayah| ayah['segments'] })
      .to eq('1:1' => letters, "#{surah}:1" => [])
    expect(exporter(recitation_with_letters("#{surah}:1", id:)).letter_segments?).to be(false)
  end
end
