# frozen_string_literal: true

module Site
  class SearchController < InertiaController
    def index
      @query = query_param
      @exact = params[:exact] == '1'
      @across = params[:across] == '1'
      @script = Search::DisplayScripts.find(params.fetch(:script, nil))
      @results = searched? ? results : nil

      render_inertia 'site/SearchPage', meta: page_meta(
        title: searched? ? "#{@query.truncate(80)} - Search the Quran - QUL" : 'Search the Quran - QUL',
        description: 'Search the Quran text in every script QUL has, with or without diacritics, ' \
                     'by phrase, pattern, passage or ayah number.',
        # Each query would otherwise be its own indexed page.
        robots: searched? ? 'noindex, follow' : 'index, follow',
      )
    end

    private

    def query_param
      params[:q].to_s.strip[0, Search::QuranText::MAX_QUERY_LENGTH]
    end

    def searched?
      @query.length >= Search::QuranText::MIN_QUERY_LENGTH
    end

    def results
      Search::ResultsPage.new(query: @query, exact: @exact, across: @across, script: @script,
                              page: params[:page],).call
    end
  end
end
