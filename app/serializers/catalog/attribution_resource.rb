# frozen_string_literal: true

module Catalog
  # How to credit a resource (Catalog::ResourcePage::Attribution): the short credit line (the
  # resource's or its licence's, else the resource name) and the line pointing to the licence tab.
  class AttributionResource < ApplicationResource
    typelize line: [:string, { nullable: true }], qul: :string
    attributes :line, :qul
  end
end
