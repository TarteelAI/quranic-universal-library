# frozen_string_literal: true

module Catalog
  # One filter of a type page's search (Catalog::Taxonomy.filters): its key and label, the values
  # applied and the values to choose from.
  class TypeFilterResource < ApplicationResource
    typelize key: [:string, { enum: Taxonomy::FILTERS.keys }], label: :string, values: [:string, { multi: true }]
    attributes :key, :label, :values

    many :options, resource: FacetLanguageResource
  end
end
