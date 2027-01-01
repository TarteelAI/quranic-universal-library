# frozen_string_literal: true

require 'clone_helper'

# What the catalog search finds beyond the exact words: spellings (Catalog::SearchKey), phrases
# that name a filter (Catalog::SearchPhrases), several values of a facet and cards.
RSpec.describe 'Catalog search recall' do
  def search(grouped: false, **filters)
    Catalog::SearchQuery.new(Catalog::SearchFilters.from(filters), grouped:).call
  end

  def ids(result) = result.matches.map { |row| row.resource.id }

  let(:published) { DownloadableResource.published }

  def resource(name, type: 'recitation', **attributes)
    used = DownloadableResource.where.not(resource_content_id: nil).pluck(:resource_content_id)
    DownloadableResource.create!(name:, resource_type: type, cardinality_type: '1_chapter', published: true,
                                 resource_content: ResourceContent.where.not(id: used).order(:id).first!, **attributes,)
  end

  describe 'spellings' do
    {
      'Zahid Al-Qaasimy' => ['qasimi', 'alqasimy', 'al qasimi', 'QAASIMI'],
      'Mahmoud Duuri' => ['mahmud duri', 'mahmood doori'],
      'Khaleel Abbaas' => ['khalil abbas'],
    }.each do |name, queries|
      it "finds #{name} by #{queries.join(', ')}" do
        created = resource(name)
        queries.each { |q| expect(ids(search(q:))).to include(created.id), q }
      end
    end

    it 'finds a recitation by an Arabic name of its reciter' do
      found = published.where(resource_type: 'recitation').find { |entry| entry.catalog_arabic_names.present? }
      skip 'needs a recitation with an Arabic name' unless found
      expect(ids(search(q: found.catalog_arabic_names.first))).to include(found.id)
    end

    it 'keeps TextKey as it was: folding has a key of its own' do
      expect(Catalog::TextKey.call('Al-Qaasimy')).to eq('al qaasimy')
    end

    it 'finds by granularity, format and lines, and by tag' do
      expect(ids(search(q: 'word by word'))).to match_array(published.where(cardinality_type: '1_word').ids)
      layouts = published.where(resource_type: 'mushaf-layout').select { |layout| layout.catalog_lines == 13 }
      expect(ids(search(q: '13 lines'))).to match_array(layouts.map(&:id))
      expect(ids(search(q: 'sqlite', type: 'font'))).to eq(ids(search(type: 'font', format: 'sqlite')))

      tagged = resource('Untitled')
      tag = DownloadableResourceTag.create!(name: 'Zzrare')
      DownloadableResourceTagging.create!(downloadable_resource: tagged, downloadable_resource_tag: tag)
      expect(ids(search(q: 'zzrare'))).to eq([tagged.id])
    end
  end

  describe 'phrases' do
    it 'reads a phrase as a filter and searches the rest' do
      result = search(q: 'husary word timing')
      expect(result.phrases.map(&:to_h)).to eq([{ label: 'Word timings', rest: 'husary' }])
      expect(result.results.map { |row| row.resource.catalog_timing }.uniq).to eq(['word'])
      expect(ids(result)).to match_array(ids(search(q: 'husary', timing: 'word')))

      gapless = search(q: 'gapless')
      expect(gapless.phrases.map(&:label)).to eq(['Surah by surah'])
      surahs = published.where(resource_type: 'recitation', cardinality_type: '1_chapter')
      expect(ids(gapless)).to match_array(surahs.ids)
    end

    it 'searches the phrase as text when its filter would leave nothing' do
      created = resource('Gapless notes', type: 'tafsir')
      result = search(q: 'gapless notes')
      expect(result.phrases).to eq([])
      expect(ids(result)).to eq([created.id])
      expect(search(q: 'word timing', type: 'font').phrases).to eq([])
    end
  end

  describe 'facets with several values' do
    it 'adds the values of one facet and narrows by two' do
      both = search(language: ['ur', 'en'], type: 'translation')
      expect(ids(both)).to match_array(ids(search(language: 'ur', type: 'translation')) +
                                       ids(search(language: 'en', type: 'translation')))
      expect(ids(search(language: 'ur,en', type: 'translation'))).to eq(ids(both))
      # A facet's own values do not narrow its counts.
      expect(both.facets[:language]).to eq(search(type: 'translation').facets[:language])
    end

    it 'separates recitations whose riwayah is not recorded from those in Hafs' do
      unrecorded = search(riwayah: 'unrecorded')
      expect(unrecorded.results.map { |row| row.resource.catalog_riwayah }.uniq).to eq([nil])
      expect(ids(unrecorded) & ids(search(riwayah: 'hafs'))).to eq([])
    end
  end

  describe 'cards' do
    it 'keeps the matching versions of a group together, the finest timing first' do
      result = search(grouped: true, type: 'recitation')
      expect(result.cards.sum { |card| card.versions.size }).to eq(result.results.size)
      expect(result.total).to eq(published.where(resource_type: 'recitation').count)

      rank = { 'word' => 0, 'ayah' => 1, 'none' => 2 }
      result.cards.each do |card|
        timings = card.versions.map { |row| rank.fetch(row.resource.catalog_timing) }
        expect(timings).to eq(timings.sort), card.title
      end
    end

    it 'counts two packagings of one recording once' do
      card = search(grouped: true, type: 'recitation').cards.find do |entry|
        recordings = entry.versions.map { |row| row.resource.catalog_recording }
        recordings.uniq.size.between?(2, recordings.size - 1)
      end
      skip 'needs a recording in both packagings' unless card
      count = card.versions.map { |row| row.resource.catalog_recording }.uniq.size
      expect(card.count_label).to eq("#{count} recordings")
    end
  end
end
