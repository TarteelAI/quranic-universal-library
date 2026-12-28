# frozen_string_literal: true

module Site
  # Props of the Quran search (Site::SearchController#index): the query and its options, the
  # scripts to show the ayahs in and the font of the chosen one, and, once the query is long
  # enough, a page of results.
  class SearchIndexResource < ApplicationResource
    typelize query: :string, exact: :boolean, across: :boolean
    attributes :query, :exact, :across

    typelize min_query_length: :number
    attribute(:min_query_length) { Search::QuranText::MIN_QUERY_LENGTH }

    typelize script: :string
    attribute(:script) { |page| page[:script].column }

    typelize scripts: 'Array<{ value: string; label: string }>'
    attribute(:scripts) { Search::DisplayScripts::ALL.map { |script| { value: script.column, label: script.label } } }

    # The font that draws the chosen script, or null for the page's Arabic fallback.
    typelize font: { nullable: true }
    one :font, source: proc { Previews.font_resolver.named(self[:script].font) }, resource: FontFilesResource

    typelize results: { nullable: true }
    one :results, resource: Search::ResultsPageResource
  end
end
