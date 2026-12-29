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

  describe 'one_time:sync_mushaf_words' do
    let(:task) { Rake::Task['one_time:sync_mushaf_words'] }

    before do
      Rails.application.load_tasks unless Rake::Task.task_defined?('one_time:sync_mushaf_words')
      word.update_columns(text_indopak_nastaleeq: 'new', text_qpc_nastaleeq: 'new',
                          text_digital_khatt_indopak: 'new dk',)
      MushafWord.where(word_id: word.id, mushaf_id: [6, 7, 8, 17, 23]).update_all(text: 'new')
      MushafWord.where(word_id: word.id, mushaf_id: 24).update_all(text: 'new dk')
      MushafWord.where(word_id: word.id, mushaf_id: [18, 29]).update_all(text: 'old')
    end

    def run(env)
      env = { 'WORDS' => word.id.to_s, 'APPLY' => nil }.merge(env)
      original = env.keys.index_with { |key| ENV.fetch(key, nil) }
      env.each { |key, value| ENV[key] = value }
      task.reenable
      task.invoke
    ensure
      original.each { |key, value| ENV[key] = value }
    end

    it 'only lists the rows without APPLY=1' do
      expect { run({}) }.to output(/2 layout rows would change/).to_stdout
      expect(layout_texts([18, 29])).to eq(18 => 'old', 29 => 'old')
    end

    it 'updates only the rows that differ, and nothing on a second run' do
      expect { run('APPLY' => '1') }.to output(/2 layout rows updated/).to_stdout
      expect(layout_texts([6, 18, 23, 24, 29])).to eq(6 => 'new', 18 => 'new', 23 => 'new', 24 => 'new dk', 29 => 'new')
      expect { run('APPLY' => '1') }.to output(/\A0 layout rows updated/).to_stdout
    end
  end
end
