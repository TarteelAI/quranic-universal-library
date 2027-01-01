# frozen_string_literal: true

module Catalog
  # The input of Catalog::SearchQuery: a text query, the chosen values of each facet (LISTS, any
  # number of each), one category or tab, a sort (none groups the results by category) and a page.
  # .from builds it from a plain hash such as a query string; values outside the vocabularies are
  # dropped, never an error. `view` is how the catalog pages lay the results out; search ignores it.
  class SearchFilters < Data.define(:q, :category, :section, :type, :language, :script, :format, :granularity,
                                    :status, :timing, :style, :riwayah, :work, :rendering, :use, :lines, :sort,
                                    :page, :view,)
    MAX_QUERY_LENGTH = 200
    VIEWS = ['grid', 'list'].freeze
    # Facet => its vocabulary. One with none (nil) takes its values from the catalog: the search
    # drops those no published resource has.
    LISTS = {
      type: Taxonomy.types, language: nil, script: Taxonomy.script_families, format: Taxonomy.formats,
      granularity: Taxonomy.granularities, status: Taxonomy.statuses, timing: Taxonomy.timings, style: nil,
      riwayah: nil, work: nil, rendering: Taxonomy.renderings, use: Taxonomy.font_uses, lines: nil,
    }.freeze

    def self.from(input) # rubocop:disable Metrics/AbcSize -- one line per key
      input = input.to_h.transform_keys(&:to_s)
      new(
        q: input['q'].is_a?(String) ? input['q'].strip.first(MAX_QUERY_LENGTH) : '',
        category: pick(input['category'], Taxonomy::CATEGORIES.values),
        section: pick(input['section'], Taxonomy.sections),
        **LISTS.to_h { |facet, options| [facet, known(list(input[facet.to_s]), options)] },
        sort: pick(input['sort'], Taxonomy.sorts),
        page: [input['page'].to_s[/\A\d+\z/].to_i, 1].max,
        view: VIEWS.include?(input['view']) ? input['view'] : VIEWS.first,
      )
    end

    # No query, filter, sort or page: the catalog's overview.
    def blank?
      q.empty? && [category, section, sort].none? && page == 1 && LISTS.keys.all? { |facet| public_send(facet).empty? }
    end

    def self.pick(value, options)
      value if value.is_a?(String) && options.any? { |option| option.key == value }
    end

    # Several values: an array, the values of an indexed hash (`script[0]=…`) or a comma list, which
    # one value is too.
    def self.list(value)
      values = case value
               when Array then value
               when Hash then value.values
               when String then value.split(',')
               else []
               end
      values.grep(String).map(&:strip).reject(&:empty?).uniq
    end

    def self.known(values, options)
      options ? values & options.map(&:key) : values
    end

    private_class_method :pick, :list, :known
  end
end
