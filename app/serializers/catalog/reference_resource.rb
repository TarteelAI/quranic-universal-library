# frozen_string_literal: true

module Catalog
  # A label with an optional link (Catalog::ResourcePage::Reference).
  class ReferenceResource < ApplicationResource
    typelize label: :string, href: [:string, { nullable: true }]
    attributes :label, :href
  end
end
