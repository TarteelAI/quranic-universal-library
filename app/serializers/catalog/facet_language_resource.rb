# frozen_string_literal: true

module Catalog
  # A filter value: its key (a language's ISO code), its name and the number of results selecting it gives.
  class FacetLanguageResource < ApplicationResource
    typelize key: :string, name: :string, count: :number
    attributes :key, :name, :count
  end
end
