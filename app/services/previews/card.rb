# frozen_string_literal: true

module Previews
  # A resource's preview at card size, for the resource cards of the catalog and type pages.
  #
  # It is the detail page's preview (Previews.for) of the start of the Quran, cut to what a card
  # shows: a layout's first page of ordinary text, a recitation's Al-Fatihah with its timings, ayah
  # 1:2 in a script or with its translation, transliteration or tafsir, a line drawn in a font, and
  # the first records of a record type. The page fetches it per card once the card is on screen
  # (Catalog::PreviewsController), so the catalog's first response carries only each card's
  # `preview_kind`. A type without a kind here keeps the card without a preview.
  module Card
    QUERY = { 'page' => '1', 'surah' => '1', 'from' => '2', 'to' => '2' }.freeze
    # Characters of a text entry a card receives: a tafsir entry can run to thousands.
    TEXT_LIMIT = 400
    # Mushaf pages looked through for one with no surah name, bismillah or centred line.
    ORDINARY_PAGES = (3..60)

    KINDS = {
      'mushaf-layout' => 'layout',
      'recitation' => 'recitation',
      'quran-script' => 'script',
      'font' => 'font',
      'translation' => 'text',
      'transliteration' => 'text',
      'tafsir' => 'text',
      **['surah-info', 'morphology', 'mutashabihat', 'similar-ayah', 'ayah-topics', 'ayah-theme', 'quran-metadata']
        .index_with('records'),
    }.freeze

    SERIALIZERS = {
      MushafLayout::Preview => CardLayoutResource,
      Recitation::Preview => CardRecitationResource,
      Script::Preview => CardScriptResource,
      Font::Preview => CardFontResource,
      Text::Preview => CardTextResource,
      Records::Preview => CardRecordsResource,
    }.freeze

    def self.kind(type)
      KINDS[type]
    end

    # The `v` of the preview URL a card fetches: a digest of the build and of the rows an editor
    # changes (the resource and its content row), so a shared cache can keep a preview for long
    # and an edit or a deploy shows on the next page load (DECISIONS.md). The other content rows
    # a preview reads (words, texts, audio files) are not in it. Nil for a type without a card
    # preview.
    def self.version(resource)
      return unless kind(resource.resource_type)

      times = [resource.updated_at, resource.resource_content&.updated_at].map { |time| time&.iso8601(6) }
      Digest::SHA256.hexdigest([build, *times].join('|'))[0, 12]
    end

    # The deployed commit where the image names one (GIT_SHA), else the frontend's digest.
    def self.build
      @build ||= ENV['GIT_SHA'].presence || ViteRuby.digest
    end

    # The card preview props, or nil when the type has no card preview or this resource cannot
    # be shown (Previews::Unavailable, no text for the ayah, or a page font whose page 1 has no
    # words).
    def self.for(resource)
      return unless kind(resource.resource_type)

      preview = Previews.for(resource, query(resource))
      return if empty?(preview)

      SERIALIZERS[preview.class]&.new(preview)&.serializable_hash
    end

    # [resource, props] for each ayah-by-ayah translation that has the card's ayah, read in two
    # queries rather than a preview each: the home page's translation card shows the ayah in
    # several. Preload each resource's content and language.
    def self.translations(resources)
      verse = Verse.select(:id, :verse_key, :verse_number, :text_uthmani)
        .find_by!(chapter_id: QUERY['surah'].to_i, verse_number: QUERY['from'].to_i)
      texts = Translation.where(verse_id: verse.id, resource_content_id: resources.map(&:resource_content_id))
        .pluck(:resource_content_id, :text).to_h
      resources.filter_map do |resource|
        text = texts[resource.resource_content_id] or next
        [resource, CardTextResource.new(text_preview(verse, resource, text)).serializable_hash]
      end
    end

    # A Previews::Text preview of one ayah-by-ayah entry, as Previews::Text builds it.
    def self.text_preview(verse, resource, text)
      ayah = Text::AyahText.new(key: verse.verse_key, text: verse.text_uthmani)
      entry = Text::Entry.new(key: verse.verse_key, ayahs: [ayah], text: Previews.sanitize(text), truncated: false,
                              footnotes: [], words: [],)
      Text::Preview.new(granularity: 'ayah', locale: Previews.locale(resource.resource_content, 'und'), surah: nil,
                        surahs: [], from: verse.verse_number, to: verse.verse_number, entries: [entry],)
    end

    # The passage of a resource's preview: QUERY, but a layout's first ordinary page and, in a
    # script of another riwayah, the ayah that riwayah numbers differently.
    def self.query(resource)
      case resource.resource_type
      when 'mushaf-layout' then QUERY.merge('page' => ordinary_page(resource).to_s)
      when 'quran-script'
        number = Script.riwayah_ayah(resource.resource_content, QUERY['surah'].to_i, QUERY['from'].to_i)
        QUERY.merge('from' => number.to_s, 'to' => number.to_s)
      else QUERY
      end
    end

    # The first page of a layout whose lines are all justified text, since the first pages of a
    # mushaf are ornate; page 1 when there is none.
    def self.ordinary_page(resource)
      mushaf = MushafLayouts::Page.mushaf_for(resource) or return 1
      special = MushafLineAlignment.where(mushaf_id: mushaf.id, page_number: ORDINARY_PAGES)
        .reject(&:is_justified?).to_set(&:page_number)
      ORDINARY_PAGES.find { |page| page <= mushaf.pages_count && special.exclude?(page) } || 1
    end

    def self.empty?(preview)
      case preview
      when Text::Preview then preview.entries.none? { |entry| text?(entry) }
      when Script::Preview then preview.ayahs.none? { |ayah| script_text?(ayah) }
      when Font::Preview
        preview.page ? preview.page.lines.none? { |line| line.words.any? } : preview.sample.text.blank?
      when Records::Preview then preview.records.empty?
      else false
      end
    end

    # Editor HTML can be empty tags: that is no text.
    def self.text?(entry)
      Previews.plain(entry.text).present? || entry.words.any? { |word| word.text.present? }
    end

    def self.script_text?(ayah)
      ayah.text.present? || ayah.words.any? { |word| word.text.present? || word.image_url.present? }
    end
  end
end
