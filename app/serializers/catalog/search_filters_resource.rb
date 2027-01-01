# frozen_string_literal: true

module Catalog
  # The filters a catalog search applied (Catalog::SearchFilters), echoed so the page shows them.
  class SearchFiltersResource < ApplicationResource
    lists = SearchFilters::LISTS.transform_values do |options|
      [:string, { multi: true, enum: options&.map(&:key) }.compact]
    end
    typelize q: :string,
             category: [:string, { nullable: true, enum: Taxonomy::CATEGORIES.keys }],
             section: [:string, { nullable: true, enum: Taxonomy.sections.map(&:key) }],
             **lists,
             sort: [:string, { nullable: true, enum: Taxonomy.sorts.map(&:key) }],
             page: :number, view: [:string, { enum: SearchFilters::VIEWS }]
    attributes :q, :category, :section, *SearchFilters::LISTS.keys, :sort, :page, :view
  end
end
