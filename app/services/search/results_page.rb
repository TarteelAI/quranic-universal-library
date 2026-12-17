# frozen_string_literal: true

module Search
  # One page of the Quran search (/search): the ayahs that match, each in the display script cut
  # into matched and unmatched parts, and the columns its match was found in.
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

    # Raises ActiveRecord::RecordNotFound for a page past the last one.
    def call
      @count = @search.relation.count
      raise ActiveRecord::RecordNotFound, "no page #{@page}" if @page > pages

      self
    end

    def pages
      [(@count.to_f / PER_PAGE).ceil, 1].max
    end

    def ayahs
      @ayahs ||= @search.ordered.offset((@page - 1) * PER_PAGE).limit(PER_PAGE).map do |verse|
        Ayah.new(key: verse.verse_key, segments: segments(verse.read_attribute(@script.column)),
                 matched_in: @search.matched_columns(verse).map { |column| DisplayScripts.label(column) },)
      end
    end

    private

    def segments(text)
      Highlighter.segments(text, @query, exact: @exact, across: @across).map do |part, matched|
        Segment.new(text: part, match: matched)
      end
    end
  end
end
