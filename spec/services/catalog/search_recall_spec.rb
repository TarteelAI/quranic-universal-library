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
      # Letter timings come with word timings.
      expect(result.results.map { |row| row.resource.catalog_timing }.uniq).to contain_exactly('letter', 'word')
      expect(ids(result)).to match_array(ids(search(q: 'husary', timing: ['letter', 'word'])))

      gapless = search(q: 'gapless')
      expect(gapless.phrases.map(&:label)).to eq(['Gapless'])
      surahs = published.where(resource_type: 'recitation', cardinality_type: '1_chapter')
      expect(ids(gapless)).to match_array(surahs.ids)
    end

    ['letter timing', 'letter timings', 'letter & word timings', 'letter by letter',
     'letter-level timestamps',].each do |q|
      it "reads \"#{q}\" as letter timings" do
        result = search(q:)
        expect(result.phrases.map(&:to_h)).to eq([{ label: 'Letter timings', rest: '' }])
        expect(ids(result)).to be_present.and(match_array(ids(search(timing: 'letter'))))
      end
    end

    it 'reads a timing without a level as any timing' do
      result = search(q: 'with timestamps')
      expect(result.phrases.map(&:label)).to eq(['Has timings'])
      expect(ids(result)).to match_array(ids(search(timing: ['letter', 'word', 'ayah'])))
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
      expect(result.total).to eq(published.where(resource_type: 'recitation').count { |row| !row.catalog_clips_of })

      rank = { 'letter' => 0, 'word' => 1, 'ayah' => 2, 'none' => 3 }
      result.cards.each do |card|
        timings = card.versions.map { |row| rank.fetch(row.resource.catalog_timing) }
        expect(timings).to eq(timings.sort), card.title
      end
    end

    it 'orders recitations by their finest timing, then by downloads, unless another sort is asked for' do
      cards = search(grouped: true, type: 'recitation').cards
      keys = cards.map { |card| [card.timing_rank, -card.downloads] }
      expect(keys).to eq(keys.sort)
      expect(search(grouped: true, type: 'recitation', sort: 'timing').cards.map(&:key)).to eq(cards.map(&:key))

      downloads = search(grouped: true, type: 'recitation', sort: 'popular').cards.map(&:downloads)
      expect(downloads).to eq(downloads.sort.reverse)
    end
  end

  describe 'ayah by ayah clips' do
    let(:clips) { published.where(resource_type: 'recitation').select(&:catalog_clips_of) }

    it 'are listed with their gapless recording, never on their own' do
      expect(clips).to be_present
      expect(clips.map(&:cardinality_type).uniq).to eq(['1_ayah'])
      rows = search(type: 'recitation').matches
      expect(rows.map { |row| row.resource.id } & clips.map(&:id)).to eq([])

      row = rows.find { |entry| entry.resource.id == clips.first.catalog_clips_of }
      own = [row.resource, *row.clips]
      expect(row.resource.cardinality_type).to eq('1_chapter')
      expect(row.clips.map(&:id)).to include(clips.first.id)
      files = own.flat_map { |resource| resource.downloadable_files.select(&:published) }
      expect(row.downloads).to eq(files.sum(&:total_download_count))
      # Each is found by its own name.
      expect(ids(search(q: clips.first.catalog_name))).to include(row.resource.id)
      expect(search(q: 'gapped').phrases.map(&:label)).to eq(['Ayah by ayah clips'])
      expect(ids(search(q: 'gapped'))).to include(row.resource.id)
    end

    it 'keep a row where the recording is not published gapless, and for a caller that names them' do
      clip = clips.first
      DownloadableResource.find(clip.catalog_clips_of).update_columns(published: false)
      Catalog::Derived.reset
      expect(ids(search(type: 'recitation'))).to include(clip.id)

      everything = Catalog::SearchQuery.new(Catalog::SearchFilters.from({}), clips: true).call
      expect(everything.total).to eq(published.count)
    end
  end
end
