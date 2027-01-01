# frozen_string_literal: true

module Catalog
  # A phrase of the query that the search used as a filter (Catalog::SearchPhrases): the filter's
  # label and the query that is left without it.
  class PhraseResource < ApplicationResource
    typelize label: :string, rest: :string
    attributes :label, :rest
  end
end
