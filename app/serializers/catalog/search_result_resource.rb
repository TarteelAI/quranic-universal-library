# frozen_string_literal: true

module Catalog
  # One catalog search result (a Catalog::SearchQuery::Row). Download totals order the results
  # and are not sent.
  class SearchResultResource < ApplicationResource
    include VersionFields

    typelize id: :number, name: :string, type: :string, to_param: :string,
             summary: [:string, { nullable: true }],
             language: [:string, { nullable: true }], granularity: [:string, { nullable: true }],
             formats: [:string, { multi: true, enum: Taxonomy.formats.map(&:key) }],
             status: [:string, { enum: Taxonomy.statuses.map(&:key) }]
    attribute(:id) { |row| row.resource.id }
    attribute(:name) { |row| row.resource.catalog_name }
    attribute(:type) { |row| row.resource.resource_type }
    attribute(:to_param) { |row| row.resource.to_param }
    attribute(:summary) { |row| row.resource.summary }
    attribute(:language) { |row| row.language&.name }
    attribute(:granularity) { |row| row.resource.cardinality_type }
    attribute(:formats, &:formats)
    attribute(:status) { |row| row.resource.status }

    # The kind of preview the card fetches once on screen (Previews::Card), or null for none.
    typelize preview_kind: [:string, { nullable: true, enum: Previews::Card::KINDS.values.uniq }]
    attribute(:preview_kind) { |row| Previews::Card.kind(row.resource.resource_type) }
    # The preview URL's `v` (Previews::Card.version), so a shared cache can keep the preview.
    typelize preview_version: [:string, { nullable: true }]
    attribute(:preview_version) { |row| Previews::Card.version(row.resource) }

    version_fields :resource.to_proc
  end
end
