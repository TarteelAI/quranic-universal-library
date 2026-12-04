# frozen_string_literal: true

module Catalog
  # One filter of a type page's search (Catalog::Taxonomy.filters): its key and label, the value
  # applied, the values to choose from and the number of values over the whole type (`choices`).
  class TypeFilterResource < ApplicationResource
    typelize key: [:string, { enum: Taxonomy::FILTERS.keys }], label: :string, value: [:string, { nullable: true }],
             choices: :number
    attributes :key, :label, :value, :choices

    many :options, resource: FacetLanguageResource
  end
end
