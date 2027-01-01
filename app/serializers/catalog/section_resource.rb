# frozen_string_literal: true

module Catalog
  # A tab of the catalog with the number of its resources the query matches. `type` is the type
  # whose page the tab is, or null for a tab of several types, which the catalog shows.
  class SectionResource < ApplicationResource
    typelize key: [:string, { enum: Taxonomy.sections.map(&:key) }], label: :string,
             type: [:string, { nullable: true }], count: :number,
             category: [:string, { enum: Taxonomy::CATEGORIES.keys }]
    attributes :key, :label, :type, :count
    attribute(:category) { |tab| Taxonomy.type(tab.types.first).category.key }
  end
end
