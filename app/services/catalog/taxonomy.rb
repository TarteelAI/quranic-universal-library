# frozen_string_literal: true

module Catalog
  # The catalog vocabulary: the 16 resource types, their labels and descriptions, and the
  # category each belongs to. This file is the one source for that copy. Pages receive it as
  # props; the React side holds no copy of it.
  module Taxonomy # rubocop:disable Metrics/ModuleLength -- vocabulary data, one entry per type
    # `hint` is the one line under the category's row on the home page.
    Category = Data.define(:key, :label, :hint)
    Type = Data.define(:key, :label, :title, :summary, :description, :category)

    CATEGORIES = [
      Category.new(key: 'audio', label: 'Audio', hint: 'Recitations with word timing'),
      Category.new(key: 'layout', label: 'Mushaf layouts', hint: 'Printed mushaf page layouts'),
      Category.new(key: 'script', label: 'Script and fonts', hint: 'Quran text and fonts'),
      Category.new(key: 'translation', label: 'Translation', hint: 'Many languages, word by word too'),
      Category.new(key: 'tafsir', label: 'Tafsir', hint: 'Commentaries and surah introductions'),
      Category.new(key: 'linguistics', label: 'Linguistics', hint: 'Roots, lemmas and grammar'),
      Category.new(key: 'topics', label: 'Topics and themes', hint: 'Topics, themes and similar ayahs'),
      Category.new(key: 'metadata', label: 'Metadata', hint: 'Surah, juz, hizb and page data'),
    ].index_by(&:key).freeze

    TYPES = [
      Type.new(
        key: 'recitation', label: 'Recitation', title: 'Recitations', category: CATEGORIES.fetch('audio'),
        summary: 'Gapless surah audio, with timestamps for each ayah, word and letter.',
        description: 'Gapless audio of full Quran recitations, one file for each surah. Many recitations have ' \
                     'timing data: the start and end time of each ayah, each word and, in some, each letter. ' \
                     'Use it to highlight the text while the audio plays.',
      ),
      Type.new(
        key: 'mushaf-layout', label: 'Mushaf layout', title: 'Mushaf layouts', category: CATEGORIES.fetch('layout'),
        summary: 'Page, line and word positions of printed mushaf editions.',
        description: 'Page, line and word positions of printed mushaf editions. Use a layout to show Quran ' \
                     'pages as they look in print. Use it with the matching font and script.',
      ),
      Type.new(
        key: 'quran-script', label: 'Quran script', title: 'Quran scripts', category: CATEGORIES.fetch('script'),
        summary: 'The Quran text in Unicode, ayah by ayah and word by word.',
        description: 'The Quran text in Unicode, ayah by ayah and word by word. Scripts include Madani ' \
                     '(Uthmani), IndoPak and simple text. Some scripts have tajweed marks.',
      ),
      Type.new(
        key: 'font', label: 'Font', title: 'Fonts', category: CATEGORIES.fetch('script'),
        summary: 'Quran fonts, glyph fonts for each mushaf page, and surah name fonts.',
        description: 'Fonts for Quran text. There are Unicode fonts, glyph fonts with one file for each ' \
                     'mushaf page, and fonts for surah names and surah headers.',
      ),
      Type.new(
        key: 'translation', label: 'Translation', title: 'Translations', category: CATEGORIES.fetch('translation'),
        summary: 'Ayah by ayah and word by word translations in many languages.',
        description: 'Translations of the Quran in many languages. Each translation is ayah by ayah or ' \
                     'word by word.',
      ),
      Type.new(
        key: 'transliteration', label: 'Transliteration', title: 'Transliterations',
        category: CATEGORIES.fetch('translation'),
        summary: 'The Arabic text in Latin letters, to help people read it aloud.',
        description: 'The Arabic text written in Latin letters, to help people read it aloud. ' \
                     'Transliterations are ayah by ayah or word by word.',
      ),
      Type.new(
        key: 'tafsir', label: 'Tafsir', title: 'Tafsirs', category: CATEGORIES.fetch('tafsir'),
        summary: 'Short and detailed commentaries, for one ayah or a group of ayahs.',
        description: 'Commentaries on the Quran in many languages. Some are short and some are detailed. ' \
                     'Each tafsir entry is for one ayah or for a group of ayahs.',
      ),
      Type.new(
        key: 'surah-info', label: 'Surah info', title: 'Surah info', category: CATEGORIES.fetch('tafsir'),
        summary: 'An introduction to each surah.',
        description: 'An introduction to each surah: when it was revealed, its main themes and its context.',
      ),
      Type.new(
        key: 'morphology', label: 'Morphology', title: 'Morphology and grammar',
        category: CATEGORIES.fetch('linguistics'),
        summary: 'Roots, lemmas, stems, grammar and dependency graphs.',
        description: 'Language data for each word of the Quran: roots, lemmas, stems, grammar terms and ' \
                     'dependency graphs.',
      ),
      Type.new(
        key: 'mutashabihat', label: 'Mutashabihat', title: 'Mutashabihat', category: CATEGORIES.fetch('topics'),
        summary: 'Similar phrases that are easy to confuse when you memorise.',
        description: 'Phrases that occur in more than one place in the Quran and are easy to confuse. ' \
                     'Use this data to help people memorise.',
      ),
      Type.new(
        key: 'similar-ayah', label: 'Similar ayah', title: 'Similar ayahs', category: CATEGORIES.fetch('topics'),
        summary: 'Ayahs with similar wording, with a match score.',
        description: 'Pairs of ayahs with similar wording. Each pair has a score that shows how closely ' \
                     'the ayahs match.',
      ),
      Type.new(
        key: 'ayah-topics', label: 'Ayah topics', title: 'Ayah topics', category: CATEGORIES.fetch('topics'),
        summary: 'Topics and concepts, with the ayahs that mention them.',
        description: 'Topics and concepts, with the ayahs that mention each one.',
      ),
      Type.new(
        key: 'ayah-theme', label: 'Ayah theme', title: 'Ayah themes', category: CATEGORIES.fetch('topics'),
        summary: 'Themes for groups of consecutive ayahs.',
        description: 'Themes for groups of consecutive ayahs. Each theme covers a range of ayahs.',
      ),
      Type.new(
        key: 'quran-metadata', label: 'Quran metadata', title: 'Quran metadata',
        category: CATEGORIES.fetch('metadata'),
        summary: 'Surah, ayah and word data, and juz, hizb, rub, manzil, ruku and sajda boundaries.',
        description: 'The structure of the Quran: surahs, ayahs and words, and where each juz, hizb, rub, ' \
                     'manzil, ruku and sajda starts and ends.',
      ),
      Type.new(
        key: 'riwayah-text', label: 'Riwayah text', title: 'Riwayah texts', category: CATEGORIES.fetch('script'),
        summary: 'The Quran text of a riwayah other than Hafs, ayah by ayah and word by word.',
        description: 'The Quran text of a riwayah, such as Warsh or Qalun, ayah by ayah and word by word. ' \
                     'Each riwayah numbers its ayahs in its own way, so use its text with its ayah numbering.',
      ),
      Type.new(
        key: 'ayah-numbering', label: 'Ayah numbering', title: 'Ayah numbering',
        category: CATEGORIES.fetch('metadata'),
        summary: 'How the ayahs of each riwayah map to the Kufi (Hafs) ayah numbers.',
        description: 'A map from the ayah numbers of each riwayah to the Kufi numbers that Hafs uses. Where ' \
                     'a riwayah splits or joins ayahs, the map shows every ayah on the other side.',
      ),
    ].index_by(&:key).freeze

    # A value of one of the search vocabularies below, with its label.
    Option = Data.define(:key, :label)

    # The tabs of the catalog: a type each, and one for the record types together. `label` names a
    # tab of several types; a tab of one type takes the type's title.
    Section = Data.define(:key, :label, :types) do
      # The type the tab is the page of, or nil for a tab of several types.
      def type = types.one? ? types.first : nil
    end
    SECTIONS = [
      *['recitation', 'translation', 'tafsir', 'quran-script', 'font', 'mushaf-layout', 'transliteration'].map do |key|
        Section.new(key: key, label: TYPES.fetch(key).title, types: [key])
      end,
      Section.new(key: 'data', label: 'Quran data',
                  types: ['quran-metadata', 'surah-info', 'morphology', 'ayah-topics', 'ayah-theme', 'mutashabihat',
                          'similar-ayah', 'riwayah-text', 'ayah-numbering',],),
    ].index_by(&:key).freeze

    # The formats a file can have. File type strings (about two dozen, several of them variants
    # of JSON and SQLite) map onto these in .format_for.
    FORMATS = [
      Option.new(key: 'json', label: 'JSON'),
      Option.new(key: 'sqlite', label: 'SQLite'),
      Option.new(key: 'csv', label: 'CSV'),
      Option.new(key: 'docx', label: 'Word document'),
      Option.new(key: 'font', label: 'Font file'),
      Option.new(key: 'svg', label: 'SVG'),
      Option.new(key: 'image', label: 'Images'),
      Option.new(key: 'other', label: 'Other'),
    ].freeze

    FONT_FILE_TYPES = ['ttf', 'otf', 'woff', 'woff2', 'font pack'].freeze

    SCRIPT_FAMILIES = [
      Option.new(key: 'madani', label: 'Madani'),
      Option.new(key: 'indopak', label: 'IndoPak'),
      Option.new(key: 'other', label: 'Other scripts'),
    ].freeze

    STATUSES = [
      Option.new(key: 'stable', label: 'Stable'),
      Option.new(key: 'beta', label: 'Beta'),
      Option.new(key: 'legacy', label: 'Legacy'),
      Option.new(key: 'superseded', label: 'Superseded'),
    ].freeze

    RENDERINGS = [
      Option.new(key: 'unicode_font', label: 'Unicode text and font'),
      Option.new(key: 'glyph_page', label: 'Glyph font for each page'),
      Option.new(key: 'image', label: 'Images'),
      Option.new(key: 'svg', label: 'SVG'),
    ].freeze

    # What a recitation's segment data times (Catalog::Recitations), the finest first: each letter and
    # word, each word, each ayah or nothing.
    TIMINGS = [
      Option.new(key: 'letter', label: 'Letter & word timings'),
      Option.new(key: 'word', label: 'Word timings'),
      Option.new(key: 'ayah', label: 'Ayah timings'),
      Option.new(key: 'none', label: 'No timing'),
    ].freeze

    # What a font draws: the headings of the font list, in order.
    FONT_USES = [
      Option.new(key: 'quran', label: 'Quran text'),
      Option.new(key: 'riwayah', label: 'Other riwayat'),
      Option.new(key: 'page', label: 'Mushaf pages, one font per page'),
      Option.new(key: 'surah-name', label: 'Surah names'),
      Option.new(key: 'juz-name', label: 'Juz names'),
      Option.new(key: 'other', label: 'Other'),
    ].freeze

    # The Quran texts by the text type a script's content row names. A script card holds the word by
    # word and ayah by ayah versions of one text.
    SCRIPT_TEXTS = {
      'text_qpc_hafs' => 'QPC Hafs', 'text_uthmani_tajweed' => 'QPC Hafs with Tajweed',
      'text_uthmani' => 'Uthmani', 'text_uthmani_simple' => 'Uthmani simple',
      'text_imlaei' => 'Imlaei', 'text_imlaei_simple' => 'Imlaei simple',
      'text_indopak' => 'IndoPak', 'text_indopak_nastaleeq' => 'IndoPak Nastaleeq',
      'text_qpc_nastaleeq' => 'QPC Nastaleeq', 'text_qpc_nastaleeq_hafs' => 'QPC Nastaleeq Hafs',
      'text_digital_khatt' => 'Digital Khatt V2', 'text_digital_khatt_v1' => 'Digital Khatt V1',
      'text_digital_khatt_indopak' => 'Digital Khatt IndoPak',
      'code_v1' => 'QPC V1 glyphs', 'code_v2' => 'QPC V2 glyphs', 'code_v4' => 'QPC V4 Tajweed glyphs',
      'qa_black_image_url' => 'Black word images', 'rq_tajweed_image_url' => 'Tajweed word images',
    }.freeze

    # What the versions of a card are called, one and several.
    VERSION_NOUNS = {
      'recitation' => ['recording', 'recordings'], 'translation' => ['translation', 'translations'],
      'morphology' => ['dataset', 'datasets'], 'quran-metadata' => ['dataset', 'datasets'],
    }.freeze
    VERSION_NOUN = ['version', 'versions'].freeze

    # How to choose among the resources of a type, for the "Which one should I pick?" block of a
    # type page. A type without its own text gets PICK_DEFAULT.
    PICKS = {
      'mushaf-layout' => 'Use the layout of the printed mushaf that your readers know. The Font column of the ' \
                         'table names the font that a layout needs. A glyph layout uses one font file for each ' \
                         'page and looks the same as the print.',
      'quran-script' => 'Use a script in the same script family as your font. Madani scripts are for most ' \
                        'readers. IndoPak scripts are for readers in South Asia. A glyph script needs its own ' \
                        'font, which the table names.',
      'font' => 'Use the font that your layout or script needs. The tables on the layout and script pages ' \
                'name the font for each one.',
    }.freeze
    PICK_DEFAULT = 'Use a current resource. Older versions stay available for apps that already use them.'

    # The columns of the comparison table on a type page, and the types that have one.
    COMPARISON_COLUMNS = [
      Option.new(key: 'script_family', label: 'Script family'),
      Option.new(key: 'pages', label: 'Pages'),
      Option.new(key: 'lines_per_page', label: 'Lines per page'),
      Option.new(key: 'rendering', label: 'Rendering'),
      Option.new(key: 'font', label: 'Font'),
      Option.new(key: 'status', label: 'Status'),
    ].index_by(&:key).freeze
    COMPARISONS = {
      'mushaf-layout' => ['script_family', 'pages', 'lines_per_page', 'rendering', 'font', 'status'],
      'quran-script' => ['script_family', 'rendering', 'font', 'status'],
      'font' => ['script_family', 'rendering', 'status'],
    }.freeze

    # Granularity is the resource's cardinality type.
    GRANULARITIES = [
      Option.new(key: '1_word', label: 'Word by word'),
      Option.new(key: '1_phrase', label: 'Phrase'),
      Option.new(key: '1_ayah', label: 'Ayah by ayah'),
      Option.new(key: 'n_ayah', label: 'Multiple ayahs'),
      Option.new(key: '1_ruku', label: 'Ruku'),
      Option.new(key: '1_page', label: 'Page by page'),
      Option.new(key: '1_chapter', label: 'Surah by surah'),
      Option.new(key: '1_rub', label: 'Rub'),
      Option.new(key: '1_hizb', label: 'Hizb'),
      Option.new(key: '1_juz', label: 'Juz'),
      Option.new(key: '1_manzil', label: 'Manzil'),
      Option.new(key: '1_sajda', label: 'Sajda'),
      Option.new(key: 'quran', label: 'Whole Quran'),
    ].freeze

    SORTS = [
      Option.new(key: 'popular', label: 'Most downloaded'),
      Option.new(key: 'name', label: 'Name'),
      Option.new(key: 'updated', label: 'Recently updated'),
    ].freeze
    # The order of recitations: the finest timing level first.
    TIMING_SORT = Option.new(key: 'timing', label: 'Best timing first').freeze

    # The search filters that fit each type, in the order its filters show them, with their labels.
    # A type page, and the catalog filtered to one type, show a filter only when the type's
    # published resources have more than one value of it. Every recitation is Arabic, so
    # recitations have no language filter.
    FILTERS = [
      Option.new(key: 'timing', label: 'Timing data'),
      Option.new(key: 'language', label: 'Language'),
      Option.new(key: 'work', label: 'Work'),
      Option.new(key: 'use', label: 'Used for'),
      Option.new(key: 'lines', label: 'Lines per page'),
      Option.new(key: 'script', label: 'Script'),
      Option.new(key: 'rendering', label: 'Rendering'),
      Option.new(key: 'format', label: 'Format'),
      Option.new(key: 'granularity', label: 'Granularity'),
      Option.new(key: 'style', label: 'Style'),
      Option.new(key: 'riwayah', label: 'Riwayah'),
    ].index_by(&:key).freeze
    TYPE_FILTERS = {
      'recitation' => ['timing', 'style', 'riwayah'],
      'mushaf-layout' => ['script', 'lines'],
      'quran-script' => ['script', 'granularity', 'rendering'],
      'font' => ['use', 'script', 'format'],
      'translation' => ['language', 'granularity'],
      'transliteration' => ['language', 'granularity'],
      'tafsir' => ['language', 'work'],
      'surah-info' => ['language'],
      'morphology' => ['granularity'],
    }.freeze
    # A style or riwayah an editor has not recorded, as a filter value.
    UNRECORDED = Option.new(key: 'unrecorded', label: 'Not recorded').freeze

    # The resource guide (/docs/:key) of each type.
    GUIDES = {
      'recitation' => 'resource-recitations', 'mushaf-layout' => 'resource-mushaf-layouts',
      'quran-script' => 'resource-quran-script', 'font' => 'resource-fonts',
      'translation' => 'resource-translations', 'transliteration' => 'resource-transliteration',
      'tafsir' => 'resource-tafsirs', 'surah-info' => 'resource-surah-information',
      'morphology' => 'resource-morphology', 'mutashabihat' => 'resource-mutashabihat',
      'similar-ayah' => 'resource-similar-ayah', 'ayah-topics' => 'resource-ayah-topics',
      'ayah-theme' => 'resource-ayah-theme', 'quran-metadata' => 'resource-quran-metadata',
    }.freeze

    # The option of the `resource_type` dropdown in .github/ISSUE_TEMPLATE/content_issue.yml for
    # each type. A type the dropdown lacks reports through the issue form chooser.
    ISSUE_TYPES = {
      'quran-script' => 'Quran script', 'font' => 'Font', 'mushaf-layout' => 'Mushaf layout',
      'translation' => 'Translation', 'tafsir' => 'Tafsir', 'transliteration' => 'Transliteration',
      'recitation' => 'Recitation / segments', 'morphology' => 'Morphology / grammar',
      'surah-info' => 'Surah info', 'ayah-topics' => 'Ayah topics', 'ayah-theme' => 'Ayah themes',
      'similar-ayah' => 'Similar ayah', 'mutashabihat' => 'Mutashabihat', 'quran-metadata' => 'Quran metadata',
      'riwayah-text' => 'Qiraat', 'ayah-numbering' => 'Qiraat',
    }.freeze

    def self.types
      TYPES.values
    end

    def self.type(key)
      TYPES[key.to_s]
    end

    def self.sections
      SECTIONS.values
    end

    # The tab a type belongs to.
    def self.section_of(type_key)
      sections.find { |section| section.types.include?(type_key) }
    end

    def self.formats = FORMATS
    def self.timings = TIMINGS
    def self.font_uses = FONT_USES
    def self.script_families = SCRIPT_FAMILIES
    def self.statuses = STATUSES
    def self.granularities = GRANULARITIES
    def self.sorts = [TIMING_SORT, *SORTS]
    def self.renderings = RENDERINGS

    # The sorts of a type's page; the first is its default.
    def self.sorts_for(type)
      type.key == 'recitation' ? sorts : SORTS
    end

    # The path of the type's resource guide, or nil for a type without one.
    def self.guide_path(type_key)
      key = GUIDES[type_key.to_s]
      Rails.application.routes.url_helpers.docs_path(key) if key
    end

    def self.pick(type)
      PICKS.fetch(type.key, PICK_DEFAULT)
    end

    def self.filters(type)
      TYPE_FILTERS.fetch(type.key, []).map { |key| FILTERS.fetch(key) }
    end

    def self.comparison_columns(type)
      COMPARISONS.fetch(type.key, []).map { |key| COMPARISON_COLUMNS.fetch(key) }
    end

    def self.label(options, key)
      options.find { |option| option.key == key }&.label
    end

    def self.format_for(file_type)
      type = file_type.to_s.strip.downcase
      return 'json' if type.end_with?('json')
      return 'sqlite' if type.end_with?('sqlite')
      return 'font' if FONT_FILE_TYPES.include?(type)
      return 'image' if type == 'images'

      FORMATS.any? { |format| format.key == type } ? type : 'other'
    end

    # "5 recordings", "1 version".
    def self.count_versions(type_key, count)
      one, many = VERSION_NOUNS.fetch(type_key, VERSION_NOUN)
      "#{count} #{count == 1 ? one : many}"
    end

    # The formats of a set of file types, each once, in vocabulary order.
    def self.formats_of(file_types)
      FORMATS.map(&:key) & file_types.map { |file_type| format_for(file_type) }
    end
  end
end
