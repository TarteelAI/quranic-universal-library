# frozen_string_literal: true

module Catalog
  # A type's resources as cards (Catalog::Cards), most downloaded first (recitations by their timing
  # first) and older versions last. The
  # query string's `q`, `sort`, `view`, the filters that fit the type (Catalog::Taxonomy.filters) and
  # `page` pick the cards through Catalog::SearchQuery. A type is searched when it has more than
  # SEARCH_ABOVE resources or a filter with more than one value among them. Only a type with more
  # than SEARCH_ABOVE resources is split into pages, of PER_PAGE cards.
  class TypesController < InertiaController
    SEARCH_ABOVE = 48
    PER_PAGE = 24
    VOCABULARIES = {
      'script' => Taxonomy.script_families, 'format' => Taxonomy.formats, 'granularity' => Taxonomy.granularities,
      'timing' => Taxonomy.timings, 'rendering' => Taxonomy.renderings, 'use' => Taxonomy.font_uses,
    }.freeze

    def show # rubocop:disable Metrics/AbcSize -- sets each prop of the page
      @type = Taxonomy.type(params[:type]) or raise ActiveRecord::RecordNotFound, "Unknown type #{params[:type]}"
      @types = Taxonomy.types
      @sorts = Taxonomy.sorts_for(@type)
      # Ayah by ayah clips are listed with their gapless recitation.
      @all = ResourcesQuery.new(type: @type.key).call.reject(&:catalog_clips_of)
      @comparison = Comparison.new(@type, @all).call
      @total = @all.size
      @search = search
      AudioHours.load(@resources)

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

    # Sets @cards, @resources (one page of matches), @sections and @view, and returns the search
    # state, or nil when the type is not searched.
    def search
      query = SearchQuery.new(SearchFilters.from({}).with(type: [@type.key]))
      facets = facets_of(query.call)
      searched = facets.any? || @total > SEARCH_ABOVE
      result = result(query, searched ? ['q', 'sort', 'page', 'view', *facets.map(&:key)] : ['view'])
      show_page(result)

      search_state(result, facets) if searched
    end

    def result(query, keys)
      filters = SearchFilters.from(request.query_parameters.slice(*keys))
      filters = filters.with(type: [@type.key], sort: filters.sort || @sorts.first.key)
      per_page = @total > SEARCH_ABOVE ? PER_PAGE : SEARCH_ABOVE
      by_language = filters.view == 'list'
      SearchQuery.new(filters, rows: query.rows, grouped: true, older_last: true, by_language:, per_page:).call
    end

    # The type's own resources have what the cards read preloaded.
    def show_page(result)
      resources = @all.index_by(&:id)
      @cards = by_heading(result.cards)
      @resources = @cards.flat_map(&:versions).map { |row| resources.fetch(row.resource.id) }
      @sections = result.sections
      @view = result.filters.view
    end

    # Fonts sit under a heading for each use, in the vocabulary's order.
    def by_heading(cards)
      return cards unless @type.key == 'font'

      uses = Taxonomy.font_uses.map(&:key)
      cards.sort_by.with_index { |card, index| [uses.index(card.versions.first.resource.catalog_font_use), index] }
    end

    # The filters that fit the type and have more than one value among its resources, `all` being
    # the search for everything of the type.
    def facets_of(all)
      Taxonomy.filters(@type).select { |facet| all.facets.fetch(facet.key.to_sym).size > 1 }
    end

    def search_state(result, facets)
      {
        q: result.filters.q, sort: result.filters.sort, page: result.page, pages: result.pages, matches: result.total,
        phrases: result.phrases, filters: facets.map { |facet| filter_state(result, facet) },
      }
    end

    # A filter of the rail: the values applied and the values to choose from under the search.
    def filter_state(result, facet)
      {
        key: facet.key, label: facet.label, values: result.filters.public_send(facet.key),
        options: filter_options(result, facet),
      }
    end

    # The values of a filter with the number of matches each gives: those of a vocabulary in its
    # order, the lines in number order, the catalog's own names most resources first.
    def filter_options(result, facet)
      counts = result.facets.fetch(facet.key.to_sym)
      options = case facet.key
                when 'lines' then counts.keys.sort_by(&:to_i).map { |lines| [lines, "#{lines} lines"] }
                when 'language', 'style', 'riwayah', 'work' then named_options(result, facet, counts)
                else VOCABULARIES.fetch(facet.key).map { |option| [option.key, option.label] }
                end
      options.filter_map { |key, name| { key: key, name: name, count: counts[key] } if counts.key?(key) }
    end

    def named_options(result, facet, counts) # rubocop:disable Metrics/AbcSize -- the names, then their order
      names = if facet.key == 'language'
                result.languages.to_h { |language| [language.iso_code, language.name] }
              else
                result.names.fetch(facet.key.to_sym).to_h { |option| [option.key, option.label] }
              end
      # Resources with no value recorded come last.
      counts.keys.sort_by.with_index { |key, index| [key == Taxonomy::UNRECORDED.key ? 1 : 0, index] }
        .map { |key| [key, names.fetch(key)] }
    end
  end
end
