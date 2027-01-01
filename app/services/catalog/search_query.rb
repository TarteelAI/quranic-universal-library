# frozen_string_literal: true

module Catalog
  # Catalog search: the published catalog filtered by Catalog::SearchFilters, with a total, one
  # page of results and facet counts. It depends on no controller, request or session, so the
  # public API can reuse it.
  #
  # The published catalog is a few hundred rows, and the text to match spans two databases, so
  # it is loaded once per request in a fixed number of queries (Catalog::Derived: resources and
  # tags from the CMS database, content rows and languages from the content database; files
  # here) and then searched, filtered, counted, sorted and paged in Ruby. If the
  # catalog grows into the thousands, filtering moves into SQL behind this interface.
  #
  # `grouped: true` pages the matches in cards (Catalog::Cards) instead of rows: a page holds
  # `per_page` cards, and its results are the rows on them. Totals and facet counts stay per
  # resource.
  #
  # A recording that is published gapless and as ayah by ayah files is one row, the gapless one: it has the
  # names, downloads and granularities of its clips (Row#clips), and their language where it has none, so
  # it is found and counted once.
  # `clips: true` keeps a row for each resource.
  class SearchQuery
    PER_PAGE = 24

    # The filters with facet counts. All but the category and the tab take several values.
    FACETS = [:category, :section, *SearchFilters::LISTS.keys].freeze

    # One published resource with what search reads: its language (the CMS row's, else the
    # content row's), its formats and download total over published files, the date of its
    # last update and its search text (Catalog::SearchText::Keys). `clips` are the resources that hold
    # the ayah files of this recording.
    Row = Data.define(:resource, :language, :formats, :downloads, :updated_at, :text, :clips) do
      def initialize(clips: [], **) = super
    end

    # `filters` are the filters applied (values no published resource has are dropped);
    # `matches` every matching row in order, `results` the rows of `page`; `facets` maps each
    # facet to {value => count}, where a count is the total that selecting that value gives,
    # under the other filters; `languages` are the languages of the published catalog and `names` the
    # names of its styles, riwayat and tafsir works. With no sort and no query, matches are
    # ordered by category and `groups` holds one Group for each
    # category on the page, in order; otherwise it is nil. `cards` are the cards of a grouped
    # page (nil ungrouped). `phrases` are the phrases of the query applied as filters, each with the
    # query left without it, and `sections` the tabs with the text's matches in each, whatever the
    # filters.
    Result = Data.define(:filters, :matches, :results, :total, :page, :pages, :facets, :languages, :names,
                         :groups, :cards, :phrases, :sections,)
    Phrase = Data.define(:label, :rest)
    # A tab (Taxonomy::Section) with the number of matches in it.
    Tab = Data.define(:key, :label, :type, :types, :count)

    # A category's run of results on the page: `count` rows here, `total` over every page.
    Group = Data.define(:category, :total, :count)

    CATEGORY_ORDER = Taxonomy::CATEGORIES.keys.each_with_index.to_h.freeze
    # The facets whose values come from the catalog, not from a vocabulary.
    OPEN_FACETS = SearchFilters::LISTS.select { |_, options| options.nil? }.keys.freeze

    # The URL value of a name from the catalog ("Kids repeat" is kids-repeat).
    def self.slug(name)
      name && TextKey.call(name).tr(' ', '-')
    end

    # `rows` are another query's `rows`, to search the same catalog again without loading it.
    # `older_last` puts cards of legacy and superseded resources after the others, and `by_language`
    # groups tafsirs by language.
    def initialize(filters, per_page: PER_PAGE, rows: nil, grouped: false, older_last: false, by_language: false,
                   clips: false)
      @filters = filters
      @per_page = per_page
      @rows = rows
      @grouped = grouped
      @older_last = older_last
      @by_language = by_language
      @clips = clips
    end

    # The published catalog as rows, loaded on first use.
    def rows
      @rows ||= load_rows
    end

    def call # rubocop:disable Metrics/AbcSize -- one pipeline: search, filter, sort, page, count
      filters = known(@filters)
      phrases, found = find(filters)
      order = order(filters)
      pages, matches = @grouped ? card_pages(found, filters, order) : row_pages(found, filters, order)
      page = filters.page.clamp(1, pages.size)
      cards = pages[page - 1] if @grouped
      results = cards ? cards.flat_map(&:versions) : pages[page - 1]

      Result.new(
        filters: filters.with(page: page), matches: matches, results: results, total: matches.size, page: page,
        pages: pages.size, facets: facets(found, filters),
        languages: rows.filter_map(&:language).uniq.sort_by(&:name), names: names,
        groups: groups(matches, results, order),
        cards: cards, sections: tabs(found), phrases: phrases.map do |phrase|
          Phrase.new(label: phrase.label, rest: SearchPhrases.without(filters.q, phrase.text))
        end,
      )
    end

    private

    # The resources and their tags come from the request's catalog (Catalog::Derived), with their
    # content rows and languages loaded; the files are the one query added here.
    def load_rows
      resources = Derived.current.resources.select(&:published)
      files = DownloadableFile.where(published: true, downloadable_resource_id: resources.map(&:id))
        .group_by(&:downloadable_resource_id)

      rows = resources.map do |resource|
        language = resource.language || resource.resource_content&.language
        build_row(resource, language, files.fetch(resource.id, []))
      end
      @clips ? rows : merge_clips(rows)
    end

    def merge_clips(rows)
      clips, listed = rows.partition { |row| row.resource.catalog_clips_of }
      clips = clips.group_by { |row| row.resource.catalog_clips_of }
      listed.map { |row| clips.key?(row.resource.id) ? with_clips(row, clips[row.resource.id]) : row }
    end

    def with_clips(row, clips)
      texts = [row, *clips].map(&:text)
      row.with(clips: clips.map(&:resource), language: row.language || clips.filter_map(&:language).first,
               downloads: row.downloads + clips.sum(&:downloads),
               text: SearchText::Keys.new(text: texts.map(&:text).join(' | '),
                                          folded: texts.map(&:folded).join(' | '),),)
    end

    def build_row(resource, language, files)
      Row.new(
        resource: resource, language: language, formats: Taxonomy.formats_of(files.map(&:file_type)),
        downloads: files.sum(&:total_download_count), updated_at: files.map(&:updated_at).max || resource.updated_at,
        text: Derived.current.search_text(resource),
      )
    end

    # Drops the values of the open facets that no published resource has.
    def known(filters)
      OPEN_FACETS.reduce(filters) do |kept, facet|
        chosen = selected(facet, kept)
        next kept if chosen.empty?

        kept.with(facet => chosen & rows.flat_map { |row| values(row, facet) })
      end
    end

    # The phrases applied as filters and the rows that match the text and those phrases. A phrase
    # that leaves no result under the filters is searched as text: the most phrases that give a
    # result win, earlier ones first.
    def find(filters)
      phrases = SearchPhrases.in(filters.q)
      phrases.size.downto(1) do |count|
        phrases.combination(count) do |applied|
          found = text_matches(SearchPhrases.without(filters.q, *applied.map(&:text)))
            .select { |row| applied.all? { |phrase| phrase?(row, phrase) } }
          return [applied, found] if found.any? { |row| mismatches(row, filters).empty? }
        end
      end
      [[], text_matches(filters.q)]
    end

    def phrase?(row, phrase)
      (phrase.type.nil? || row.resource.resource_type == phrase.type) &&
        values(row, phrase.facet).intersect?(phrase.values)
    end

    # Every word of the query is in the text, in one of its spellings.
    def text_matches(query)
      words = SearchKey.words(query)
      rows.select do |row|
        words.all? { |forms| forms.any? { |form| row.text.text.include?(form) || row.text.folded.include?(form) } }
      end
    end

    # No sort and no query: by category, in each the finest timing (audio alone has one), then the most downloaded first.
    def order(filters)
      filters.sort || (TextKey.call(filters.q).empty? ? :category : 'popular')
    end

    def row_pages(found, filters, order)
      matches = sort(found.select { |row| mismatches(row, filters).empty? }, order)
      [matches.each_slice(@per_page).to_a.presence || [[]], matches]
    end

    def card_pages(found, filters, order)
      matched = found.select { |row| mismatches(row, filters).empty? }
      cards = sort_cards(Cards.new(matched, by_language: @by_language).call, order)
      cards = cards.partition { |card| !card.older? }.flatten(1) if @older_last
      [cards.each_slice(@per_page).to_a.presence || [[]], cards.flat_map(&:versions)]
    end

    def category(row)
      Taxonomy.type(row.resource.resource_type).category.key
    end

    def section(row)
      Taxonomy.section_of(row.resource.resource_type)&.key
    end

    # The tabs that have resources at all.
    def tabs(found)
      counts = found.map { |row| section(row) }.tally
      published = rows.to_set { |row| section(row) }
      Taxonomy.sections.select { |section| published.include?(section.key) }
        .map { |section| Tab.new(**section.to_h, type: section.type, count: counts.fetch(section.key, 0)) }
    end

    def groups(matches, results, order)
      return unless order == :category

      totals = matches.map { |row| category(row) }.tally
      results.chunk { |row| category(row) }.map do |key, rows|
        Group.new(category: Taxonomy::CATEGORIES.fetch(key), total: totals.fetch(key), count: rows.size)
      end
    end

    # The values of a row a facet counts and filters by, as strings.
    def values(row, facet) # rubocop:disable Metrics/CyclomaticComplexity, Metrics/AbcSize -- a table of the facets
      resource = row.resource
      value = case facet
              when :category then category(row)
              when :section then section(row)
              when :type then resource.resource_type
              when :language then row.language&.iso_code
              when :script then resource.script_family
              when :format then return row.formats
              when :granularity then return [resource, *row.clips].filter_map(&:cardinality_type).uniq
              when :status then resource.status
              when :timing then resource.catalog_timing
              when :style then recorded(resource, resource.catalog_style)
              when :riwayah then recorded(resource, resource.catalog_riwayah)
              when :work then self.class.slug(resource.catalog_group&.title) if resource.resource_type == 'tafsir'
              when :rendering then resource.rendering
              when :use then resource.catalog_font_use
              when :lines then resource.catalog_lines&.to_s
              end
      [value].compact
    end

    # A recitation's style or riwayah; one an editor has not recorded has a value of its own.
    def recorded(resource, name)
      return unless resource.resource_type == 'recitation'

      name ? self.class.slug(name) : Taxonomy::UNRECORDED.key
    end

    def selected(facet, filters)
      Array(filters.public_send(facet))
    end

    # The options of the facets named in the catalog, unrecorded values last.
    def names # rubocop:disable Metrics/AbcSize -- three lists of names
      recitations = rows.map(&:resource).select { |resource| resource.resource_type == 'recitation' }
      tafsirs = rows.map(&:resource).select { |resource| resource.resource_type == 'tafsir' }
      { style: options(recitations.map(&:catalog_style)) + [Taxonomy::UNRECORDED],
        riwayah: options(recitations.map(&:catalog_riwayah)) + [Taxonomy::UNRECORDED],
        work: options(tafsirs.filter_map(&:catalog_group).map(&:title)), }
    end

    def options(names)
      names.compact.uniq.sort.map { |name| Taxonomy::Option.new(key: self.class.slug(name), label: name) }
    end

    # The facets whose filter the row does not pass.
    def mismatches(row, filters)
      active(filters).reject { |facet| values(row, facet).intersect?(selected(facet, filters)) }
    end

    def active(filters)
      (@active ||= {})[filters] ||= FACETS.reject { |facet| selected(facet, filters).empty? }
    end

    # Value counts of each facet over the rows that match every other filter. Selected values
    # with no rows are kept, with 0.
    def facets(rows, filters) # rubocop:disable Metrics/AbcSize -- one pass over the rows for every facet
      missed = rows.map { |row| [row, mismatches(row, filters)] }.select { |_, facets| facets.size < 2 }
      FACETS.index_with do |facet|
        tally = missed.select { |_, facets| facets.empty? || facets.first == facet }
          .flat_map { |row, _| values(row, facet) }.tally
        selected(facet, filters).each { |value| tally[value] ||= 0 }
        tally.sort_by { |value, count| [-count, value] }.to_h
      end
    end

    def sort(rows, order) # rubocop:disable Metrics/AbcSize -- a table of the orders, as in sort_cards
      case order
      when 'name' then rows.sort_by { |row| name_key(row) }
      when 'updated' then rows.sort_by { |row| [-row.updated_at.to_f, *name_key(row)] }
      when 'timing' then rows.sort_by { |row| [Cards.timing_rank(row.resource), -row.downloads, *name_key(row)] }
      when :category
        rows.sort_by do |row|
          [CATEGORY_ORDER.fetch(category(row)), Cards.timing_rank(row.resource), -row.downloads, *name_key(row)]
        end
      else rows.sort_by { |row| [-row.downloads, *name_key(row)] }
      end
    end

    def name_key(row)
      [TextKey.call(row.resource.catalog_name), row.resource.id]
    end

    def sort_cards(cards, order) # rubocop:disable Metrics/AbcSize -- a table of the orders
      cards.sort_by do |card|
        name = [TextKey.call(card.title), card.versions.first.resource.id]
        case order
        when 'name' then name
        when 'updated' then [-card.updated_at.to_f, *name]
        when 'timing' then [card.timing_rank, -card.downloads, *name]
        # Within audio the finest timing comes first, as on the recitations' own page.
        when :category
          [CATEGORY_ORDER.fetch(category(card.versions.first)), card.timing_rank, -card.downloads, *name]
        else [-card.downloads, *name]
        end
      end
    end
  end
end
