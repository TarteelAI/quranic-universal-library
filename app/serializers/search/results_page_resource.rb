# frozen_string_literal: true

module Search
  class ResultsPageResource < ApplicationResource
    typelize page: :number, pages: :number, count: :number
    attributes :page, :pages, :count

    typelize ayahs: 'Array<{ key: string; matchedIn: string[]; segments: Array<{ text: string; match: boolean }> }>'
    attribute(:ayahs) do |results|
      results.ayahs.map do |ayah|
        { key: ayah.key, matchedIn: ayah.matched_in, segments: ayah.segments.map(&:to_h) }
      end
    end
  end
end
