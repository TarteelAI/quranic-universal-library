# frozen_string_literal: true

module Catalog
  # Props of the catalog page (Catalog::ResourcesController#index): one page of search results,
  # the cards they are on, their category groups, the total, the facet counts, the filters applied,
  # the phrases of the query used as filters and the tabs. The unfiltered catalog is the overview
  # (Catalog::Overview): `overview` names its sections and the results are the ones it picks. The
  # vocabularies do not change between searches, so the client receives them once.
  class ResourcesIndexResource < ApplicationResource
    typelize total: :number, page: :number, pages: :number
    attributes :total, :page, :pages

    one :filters, resource: SearchFiltersResource
    many :results, resource: SearchResultResource
    many :cards, resource: CardResource
    typelize overview: { nullable: true }
    many :overview, resource: OverviewSectionResource
    many :phrases, resource: PhraseResource
    many :sections, resource: SectionResource
    # The category headings over the results, when they are grouped (no sort and no query).
    typelize groups: { nullable: true }
    many :groups, resource: SearchGroupResource
    one :facets, resource: FacetsResource
    one :vocabularies, source: proc { slice(:languages, :names) }, resource: VocabulariesResource, inertia: :once
  end
end
