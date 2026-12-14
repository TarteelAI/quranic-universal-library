# frozen_string_literal: true

module Catalog
  # /resources/:type, while the `catalog` page group is on (PageGroups). An unknown type is a 404.
  #
  # A type with more than SEARCH_ABOVE published resources, or with a filter that fits it
  # (Catalog::Taxonomy.filters) and has more than one value among its resources, is searched
  # (Catalog::SearchQuery): the query string's `q`, `sort`, those filters and `page` pick the
  # cards, older versions last, so the page's sections keep their order across pages. Only a type
  # with more than SEARCH_ABOVE resources is split into pages of PER_PAGE.
  class TypesController < InertiaController
    SEARCH_ABOVE = 48
    PER_PAGE = 24
    VOCABULARIES = {
      'script' => Taxonomy.script_families, 'format' => Taxonomy.formats, 'granularity' => Taxonomy.granularities,
    }.freeze

    def show
      @type = Taxonomy.type(params[:type]) or raise ActiveRecord::RecordNotFound, "Unknown type #{params[:type]}"
      @types = Taxonomy.types
      @resources = ResourcesQuery.new(type: @type.key).call
      @comparison = Comparison.new(@type, @resources).call
      @total = @resources.size
      @search = search

      render_inertia 'catalog/TypePage', meta: page_meta(
        title: "#{@type.title} - QUL",
        description: @type.description,
        json_ld: {
          '@type': 'CollectionPage',
          isPartOf: { '@type': 'WebSite', name: PageMeta::SITE_NAME, url: SeoHelper::HOST },
        },
      )
    end

    private

    # Narrows @resources to one page of matches and returns the search state, or nil when the
    # type is not searched.
    def search # rubocop:disable Metrics/AbcSize -- one pipeline: the filters that fit, search, page
      query = SearchQuery.new(SearchFilters.from({}).with(type: @type.key))
      @choices = query.call.facets
      facets = facets_of
      return if facets.empty? && @total <= SEARCH_ABOVE

      filters = SearchFilters.from(request.query_parameters.slice('q', 'sort', 'page', *facets.map(&:key)))
      filters = filters.with(type: @type.key, sort: filters.sort || 'name', script: filters.script.first(1))
      result = SearchQuery.new(filters, rows: query.rows).call
      pages = pages_of(result.matches)
      page = filters.page.clamp(1, pages.size)

      @resources = pages[page - 1]
      search_state(result, facets, page, pages.size)
    end

    # The filters that fit the type and have more than one value among its resources.
    def facets_of
      Taxonomy.filters(@type).select { |facet| choices(facet) > 1 }
    end

    # The number of values a filter has among the type's resources, whatever the search.
    def choices(facet)
      @choices.fetch(facet.key.to_sym).size
    end

    def search_state(result, facets, page, pages)
      {
        q: result.filters.q, sort: result.filters.sort, page: page, pages: pages, matches: result.total,
        filters: facets.map { |facet| filter_state(result, facet) },
      }
    end

    # A filter of the bar: the value applied, the values to choose from under the search, and how
    # many it has over the whole type (the page picks pills or a dropdown by that, so a search
    # does not swap one for the other).
    def filter_state(result, facet)
      value = Array(result.filters.public_send(facet.key)).first
      {
        key: facet.key, label: facet.label, value: value, choices: choices(facet),
        options: filter_options(result, facet),
      }
    end

    # The values of a filter with the number of matches each gives: languages most resources
    # first, the others in vocabulary order.
    def filter_options(result, facet)
      counts = result.facets.fetch(facet.key.to_sym)
      return language_options(result, counts) if facet.key == 'language'

      VOCABULARIES.fetch(facet.key).filter_map do |option|
        { key: option.key, name: option.label, count: counts[option.key] } if counts.key?(option.key)
      end
    end

    def language_options(result, counts)
      names = result.languages.to_h { |language| [language.iso_code, language.name] }
      counts.map { |key, count| { key: key, name: names.fetch(key), count: count } }
    end

    # The type's resources (with what the cards read preloaded) in the order of the search rows,
    # older versions last, in pages of PER_PAGE (one page for a type with SEARCH_ABOVE or fewer);
    # one empty page when nothing matches.
    def pages_of(rows)
      cards = @resources.index_by(&:id)
      ranked = rows.map { |row| cards.fetch(row.resource.id) }.sort_by.with_index { |card, index| [rank(card), index] }
      ranked.each_slice(@total > SEARCH_ABOVE ? PER_PAGE : SEARCH_ABOVE).to_a.presence || [[]]
    end

    def rank(resource)
      resource.legacy? || resource.superseded? ? 1 : 0
    end
  end
end
