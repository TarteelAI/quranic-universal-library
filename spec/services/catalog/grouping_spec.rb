# frozen_string_literal: true

require 'clone_helper'

# The rules that put versions on one card, on made-up facts: no database.
RSpec.describe Catalog::Grouping do
  def facts(id: 1, type: 'translation', **fields)
    described_class::Facts.new(id:, type:, name: 'A name', cardinality: '1_ayah', older: false, **fields)
  end

  def recitation(reciter: [5, 'A Reciter'], style: 'Murattal', recording: 'surah-1')
    Catalog::Recitations::Facts.new(reciter:, style:, riwayah: nil, timing: 'none', recording:, arabic_names: [])
  end

  it 'groups by the key the data holds for each type' do
    groups = [
      facts(type: 'recitation', recitation: recitation),
      facts(type: 'translation', language: ['ur', 'Urdu']),
      facts(type: 'tafsir', mukhtasar: true),
      facts(type: 'quran-script', text_type: 'text_qpc_hafs'),
      facts(type: 'morphology'),
    ].map { |entry| described_class.group(entry) }

    expect(groups.map(&:key)).to eq(['recitation:reciter-5', 'translation:ur', 'tafsir:al-mukhtasar',
                                     'quran-script:text_qpc_hafs', 'morphology',])
    expect(groups.map(&:title)).to eq(['A Reciter', 'Urdu', 'Al-Mukhtasar', 'QPC Hafs', 'Morphology and grammar'])
  end

  it 'gives no group without a key, and never reads one from the name' do
    expect(described_class.group(facts(type: 'recitation', name: 'A Reciter (Murattal)'))).to be_nil
    expect(described_class.group(facts(type: 'recitation', recitation: recitation(reciter: nil)))).to be_nil
    expect(described_class.group(facts(type: 'tafsir', name: 'Tafsir Ibn Kathir'))).to be_nil
    expect(described_class.group(facts(type: 'font'))).to be_nil
  end

  it "takes an editor's group over the computed one, but none for an older version" do
    group = described_class.group(facts(type: 'tafsir', group: 'Tafsir Ibn Kathir'))
    expect(group.to_h).to eq(key: 'tafsir:tafsir-ibn-kathir', title: 'Tafsir Ibn Kathir')
    expect(described_class.group(facts(language: ['ur', 'Urdu'], older: true))).to be_nil
  end

  it 'labels two packagings of one recording alike, and numbers recordings that share a style' do
    members = [
      facts(id: 1, type: 'recitation', recitation: recitation(recording: 'surah-1')),
      facts(id: 2, type: 'recitation', recitation: recitation(recording: 'surah-1')),
      facts(id: 3, type: 'recitation', recitation: recitation(recording: 'surah-2')),
      facts(id: 4, type: 'recitation', recitation: recitation(style: nil, recording: 'surah-3')),
      facts(id: 5, type: 'recitation', recitation: recitation(recording: 'surah-4'), version: 'Studio'),
    ]
    expect(described_class.labels(members)).to eq(
      1 => 'Murattal 1', 2 => 'Murattal 1', 3 => 'Murattal 2', 4 => 'Recording', 5 => 'Studio',
    )
  end

  it 'names the riwayah of a recording without a style only when it is not Hafs, whatever its row is called' do
    label = lambda do |riwayah|
      facts = recitation(style: nil).with(riwayah:, hafs_name: "Hafs 'an 'Asim")
      described_class.label(facts(type: 'recitation', recitation: facts))
    end
    expect(label.call('Warsh')).to eq('Warsh')
    expect(label.call("Hafs 'an 'Asim")).to eq('Recording')
    expect(label.call(nil)).to eq('Recording')
  end
end
