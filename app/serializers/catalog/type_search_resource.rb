# frozen_string_literal: true

module Catalog
  # The search state of a searched type page (Catalog::TypesController): the query, the sort and
  # the page applied, the page count, the number of matches, and the filters that fit the type.
  class TypeSearchResource < ApplicationResource
    typelize q: :string, sort: [:string, { enum: Taxonomy.sorts.map(&:key) }], page: :number, pages: :number,
             matches: :number
    attributes :q, :sort, :page, :pages, :matches

    many :filters, resource: TypeFilterResource
  end
end
