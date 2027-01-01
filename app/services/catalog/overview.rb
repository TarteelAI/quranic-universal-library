# frozen_string_literal: true

module Catalog
  # The catalog with nothing searched or filtered: for each tab the most downloaded cards, a few of
  # them, out of the rows of a Catalog::SearchQuery; recitations with the finest timing come first. Older
  # versions are never picked.
  class Overview
    PICKS = 3
    # Fonts and layouts are small cards, four to a row.
    SMALL_PICKS = { 'font' => 4, 'mushaf-layout' => 4 }.freeze

    Part = Data.define(:key, :total, :cards)

    def initialize(rows)
      @rows = rows
    end

    # A Part for each tab with resources, in tab order.
    def call # rubocop:disable Metrics/AbcSize -- one pass to pick, one to count
      cards = Cards.new(@rows).call.reject(&:older?)
        .sort_by { |card| [card.timing_rank, -card.downloads, TextKey.call(card.title)] }
        .group_by { |card| section(card.type) }
      totals = @rows.map { |row| section(row.resource.resource_type) }.tally

      Taxonomy.sections.filter_map do |section|
        next unless cards.key?(section)

        picks = cards[section].first(SMALL_PICKS.fetch(section.key, PICKS))
        Part.new(key: section.key, total: totals.fetch(section), cards: picks)
      end
    end

    private

    def section(type_key)
      Taxonomy.section_of(type_key)
    end
  end
end
