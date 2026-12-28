# frozen_string_literal: true

module Catalog
  # A resource type as a search filter value: its label, category and the filters that fit it
  # (Catalog::Taxonomy.filters), without the copy Catalog::TypeResource carries, which the
  # catalog's first response has no use for.
  class TypeOptionResource < ApplicationResource
    typelize key: :string, label: :string
    attributes :key, :label

    typelize filters: [:string, { multi: true, enum: Taxonomy::FILTERS.keys }]
    attribute(:filters) { |type| Taxonomy.filters(type).map(&:key) }

    one :category, resource: CategoryResource
  end
end
