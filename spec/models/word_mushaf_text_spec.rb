# frozen_string_literal: true

require 'clone_helper'
require 'rake'

RSpec.describe Word do
  let(:word) { described_class.unscoped.find_by!(location: '4:15:16') }

  def layout_texts(ids)
    MushafWord.where(word_id: word.id, mushaf_id: ids).order(:mushaf_id).pluck(:mushaf_id, :text).to_h
  end

  it 'copies a changed Indopak Nastaleeq text to every layout of that script and to the ayah' do
    others = MushafWord.where(word_id: word.id).where.not(mushaf_id: [6, 7, 8, 17, 18, 29]).order(:id).pluck(:id, :text)

    word.update!(text_indopak_nastaleeq: 'changed')

    expect(layout_texts([6, 7, 8, 17, 18, 29])).to eq([6, 7, 8, 17, 18, 29].index_with('changed'))
    expect(word.verse.reload.text_indopak_nastaleeq.split).to include('changed')
    expect(MushafWord.where(word_id: word.id).where.not(mushaf_id: [6, 7, 8, 17, 18, 29]).order(:id).pluck(:id,
                                                                                                           :text,)).to eq(others)
  end

  it 'leaves the layouts alone when no script text changed' do
    before = MushafWord.where(word_id: word.id).order(:id).pluck(:text)

    word.update!(line_number: word.line_number.to_i + 1)

    expect(MushafWord.where(word_id: word.id).order(:id).pluck(:text)).to eq(before)
  end

  # A new text layout must be added to SCRIPT_MUSHAFS, or its text goes stale.
  it 'lists every layout whose text is a copy of a script column' do
    listed = Word::SCRIPT_MUSHAFS.values.flatten
    sample = described_class.unscoped.where(chapter_id: 2).order(:id).limit(300).index_by(&:id)
    unlisted = (Mushaf.pluck(:id) - listed).select do |id|
      rows = MushafWord.where(mushaf_id: id, word_id: sample.keys).pluck(:word_id, :text)
      rows.any? && Word::SCRIPT_MUSHAFS.keys.any? do |column|
        rows.count { |word_id, text| sample[word_id][column] == text } > rows.size * 0.95
      end
    end

    expect(unlisted).to be_empty
  end
end
