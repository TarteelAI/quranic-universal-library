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
end
