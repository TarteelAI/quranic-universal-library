# frozen_string_literal: true

module Catalog
  # How to credit a resource (Catalog::ResourcePage::Attribution): the credit line, if the
  # resource or its licence has one, and the line QUL adds.
  class AttributionResource < ApplicationResource
    typelize line: [:string, { nullable: true }], qul: :string
    attributes :line, :qul
  end
end
