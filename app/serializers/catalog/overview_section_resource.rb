# frozen_string_literal: true

module Catalog
  # A section of the catalog's overview (Catalog::Overview::Part): its tab, the number of resources in
  # it and how many of the page's cards it shows.
  class OverviewSectionResource < ApplicationResource
    typelize key: [:string, { enum: Taxonomy.sections.map(&:key) }], total: :number, cards: :number
    attributes :key, :total
    attribute(:cards) { |part| part.cards.size }
  end
end
