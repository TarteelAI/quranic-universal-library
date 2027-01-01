# frozen_string_literal: true

module Catalog
  # A card of the catalog (Catalog::Cards::Card): its title and the ids of its versions, in the order
  # its pills list them. The first is the one it shows. The versions themselves are in the page's
  # resources.
  class CardResource < ApplicationResource
    typelize key: :string, title: :string, type: :string, ids: [:number, { multi: true }]
    attributes :key, :title, :type
    attribute(:ids) { |card| card.versions.map { |row| row.resource.id } }

    typelize category: [:string, { enum: Taxonomy::CATEGORIES.keys }]
    attribute(:category) { |card| Taxonomy.type(card.type).category.key }

    # How many versions there are ("5 recordings", "31 languages"), or null for a card of one.
    typelize count: [:string, { nullable: true }]
    attribute(:count, &:count_label)

    # What a font is used for: the heading it sits under.
    typelize heading: [:string, { nullable: true }]
    attribute(:heading) do |card|
      Taxonomy.label(Taxonomy.font_uses, card.versions.first.resource.catalog_font_use)
    end
  end
end
