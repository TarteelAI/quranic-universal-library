# frozen_string_literal: true

require 'clone_helper'

# Which letter timings may be served, and the short form a preview sends them in. The rows are made here.
RSpec.describe Audio::LetterTimings do
  let(:letters) { [[1, 'بِ', 0, 90], [1, 'سْ', 90, 120]] }

  # A recitation whose segments all have these letters, and no other letters.
  def timed(recitation_id)
    Audio::Segment.where(audio_recitation_id: recitation_id).update_all(letter_segments: letters)
  end

  def segment(recitation_id, verse_key)
    Audio::Segment.find_by!(audio_recitation_id: recitation_id, verse_key:)
  end

  it 'serves none of a recitation on licence hold, whatever its rows have' do
    described_class::LICENCE_HOLD.each do |id|
      timed(id)
      expect(segment(id, '1:2').get_letter_segments).to eq(letters)
      expect(described_class.of(segment(id, '1:2'))).to eq([])
      expect(described_class.segments(id)).to be_empty
      expect(described_class.coverage(id)).to be_nil
    end
  end

  it 'leaves out the surahs whose letters do not match the audio, and says so in the coverage' do
    id, (surah,) = described_class::MISTIMED_SURAHS.first
    timed(id)

    expect(described_class.of(segment(id, "#{surah}:1"))).to eq([])
    expect(described_class.of(segment(id, '1:1'))).to eq(letters)
    expect(described_class.coverage(id).to_s).to end_with("ayahs, all but Surah #{surah}")
  end

  it 'counts the ayahs with letters, and names what is missing while that is little' do
    id = Audio::Segment.where(verse_id: 1).where.not(audio_recitation_id: [*described_class::LICENCE_HOLD, 164])
      .where(audio_recitation_id: Audio::Segment.group(:audio_recitation_id).having('count(*) = 6236')
        .select(:audio_recitation_id)).pick(:audio_recitation_id)
    timed(id)
    expect(described_class.coverage(id).to_s).to eq('6,236 of 6,236 ayahs')

    segment(id, '1:1').update_columns(letter_segments: [])
    expect(described_class.coverage(id).to_s).to eq('6,235 of 6,236 ayahs, all but 1:1')

    Audio::Segment.where(audio_recitation_id: id, chapter_id: 3).where('verse_number < 10')
      .update_all(letter_segments: nil)
    expect(described_class.coverage(id).to_s).to eq('6,226 of 6,236 ayahs')
  end

  describe '.pack' do
    it 'keeps one list for each run of a word, each letter following on from the last' do
      expect(described_class.pack([*letters, [2, 'ٱ', 120, 300], [2, 'ل', 120, 300]]))
        .to eq([[1, 0, 'بِ', 90, 'سْ', 30], [2, 120, 'ٱ|ل', 180]])
    end

    it 'moves the clock across a gap and back where letters overlap' do
      expect(described_class.pack([[1, 'ا', 0, 50], [1, 'ب', 80, 100], [1, 'ت', 90, 110]]))
        .to eq([[1, 0, 'ا', 50, '', 30, 'ب', 20, '', -10, 'ت', 20]])
      expect(described_class.pack([])).to eq([])
    end
  end
end
