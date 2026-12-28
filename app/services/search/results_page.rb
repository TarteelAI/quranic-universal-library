# frozen_string_literal: true

module Search
  class ResultsPage
    PER_PAGE = 20

    Ayah = Data.define(:key, :segments, :matched_in)
    Segment = Data.define(:text, :match)

    attr_reader :page, :count

    def initialize(query:, exact:, across:, script:, page:)
      @query = query
      @exact = exact
      @across = across
      @script = script
      @page = [page.to_i, 1].max
      @search = QuranText.new(query:, exact:, across:)
    end

    # A pattern the database or Ruby rejects (or gives up on) finds nothing.
    def call
      @count = invalid_pattern(0) { @search.relation.count }
      raise ActiveRecord::RecordNotFound, "no page #{@page}" if @page > pages

      self
    end

    def pages
      [(@count.to_f / PER_PAGE).ceil, 1].max
    end

    def ayahs
      return [] if @count.zero?

      @ayahs ||= invalid_pattern([]) do
        verses.map do |verse|
          Ayah.new(key: verse.verse_key, segments: segments(verse.read_attribute(@script.column)),
                   matched_in: @search.matched_columns(verse).map { |column| DisplayScripts.label(column) },)
        end
      end
    end

    private

    def verses
      columns = ['id', 'verse_key', 'verse_index', @script.column]
      columns |= QuranText::SEARCH_COLUMNS if @search.matches_columns?
      @search.ordered.select(*columns).offset((@page - 1) * PER_PAGE).limit(PER_PAGE)
    end

    def segments(text)
      parts = Highlighter.segments(text, @query, exact: @exact, across: @across, pattern: @search.pattern)
      parts.map { |part, matched| Segment.new(text: part, match: matched) }
    end

    def invalid_pattern(fallback)
      yield
    rescue RegexpError
      fallback
    rescue ActiveRecord::StatementInvalid => e
      raise unless e.cause.is_a?(PG::InvalidRegularExpression)

      fallback
    end
  end
end
