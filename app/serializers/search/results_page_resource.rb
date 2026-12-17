# frozen_string_literal: true

module Search
  # A page of Quran search results (Search::ResultsPage): each ayah's key, its text cut into
  # matched and unmatched parts, and the scripts its match was found in.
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
