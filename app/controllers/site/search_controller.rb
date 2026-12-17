# frozen_string_literal: true

module Site
  # /search: the Quran text search. The query and its options are in the query string (`q`,
  # `exact`, `across`, `script`, `page`); a query shorter than Search::QuranText::MIN_QUERY_LENGTH
  # searches nothing.
  class SearchController < InertiaController
    def index
      @query = params[:q].to_s.strip
      @exact = params[:exact] == '1'
      @across = params[:across] == '1'
      @script = Search::DisplayScripts.find(params.fetch(:script, nil))
      @results = searched? ? results : nil

      render_inertia 'site/SearchPage', meta: page_meta(
        title: searched? ? "#{@query} - Search the Quran - QUL" : 'Search the Quran - QUL',
        description: 'Search the Quran text in every script QUL has, with or without diacritics, ' \
                     'by phrase, pattern, passage or ayah number.',
        # Result pages are endless variations of one page.
        robots: searched? ? 'noindex, follow' : 'index, follow',
      )
    end

    private

    def searched?
      @query.length >= Search::QuranText::MIN_QUERY_LENGTH
    end

    def results
      Search::ResultsPage.new(query: @query, exact: @exact, across: @across, script: @script,
                              page: params[:page],).call
    end
  end
end
