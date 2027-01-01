# frozen_string_literal: true

module Catalog
  # Search rows as cards: one for each group of versions (Catalog::Grouping) and one for each row
  # without a group. A card holds only the rows that matched, so a filter also narrows the versions
  # a card offers. The cards are ordered as the rows would be: by the downloads of a card's rows
  # together, by its title, or by its last update.
  class Cards
    # `versions` are rows in the order the card lists them; the card shows the first.
    Card = Data.define(:key, :title, :versions) do
      def type = versions.first.resource.resource_type
      def downloads = versions.sum(&:downloads)
      def updated_at = versions.map(&:updated_at).max

      # "5 recordings", "31 languages" when each version is in its own language, or nil for one version.
      # Two packagings of one recording are one.
      def count_label # rubocop:disable Metrics/AbcSize -- one question of each version
        distinct = versions.uniq { |row| row.resource.catalog_recording || row.resource.id }
        return if distinct.one?

        languages = versions.map(&:language)
        by_language = ['tafsir', 'surah-info'].include?(type) && languages.all? && languages.uniq.size == versions.size
        by_language ? "#{distinct.size} languages" : Taxonomy.count_versions(type, distinct.size)
      end

      # Its finest timing level: the first version's. Cards of other types all have the same rank.
      def timing_rank = Cards.timing_rank(versions.first.resource)

      def older? = versions.all? { |row| row.resource.legacy? || row.resource.superseded? }
    end

    TIMING_RANK = Taxonomy.timings.each_with_index.to_h { |timing, index| [timing.key, index] }.freeze

    def self.timing_rank(resource) = TIMING_RANK.fetch(resource.catalog_timing, TIMING_RANK.size)

    # `by_language` puts tafsirs under their language, as the list of a tafsir page does.
    def initialize(rows, by_language: false)
      @rows = rows
      @by_language = by_language
    end

    def call
      @rows.group_by { |row| key(row) }.map do |key, rows|
        Card.new(key: key, title: title(rows.first), versions: rows.sort_by { |row| rank(row) })
      end
    end

    private

    def key(row)
      return "language:#{row.language&.iso_code}" if by_language?(row)

      row.resource.catalog_group&.key || "resource:#{row.resource.id}"
    end

    def title(row)
      return row.language.name.split(',').first if by_language?(row)

      row.resource.catalog_group&.title || row.resource.catalog_name.squish
    end

    def by_language?(row)
      @by_language && row.language && row.resource.resource_type == 'tafsir'
    end

    # The version a card first shows is the one that says most of the group: a recitation with the
    # finest timing, gapless before ayah files, a translation of whole
    # ayahs, else the most downloaded.
    def rank(row)
      resource = row.resource
      finest = case resource.resource_type
               when 'recitation'
                 [Cards.timing_rank(resource), resource.cardinality_type == '1_chapter' ? 0 : 1]
               when 'translation', 'transliteration' then [resource.cardinality_type == '1_word' ? 1 : 0]
               else [0]
               end
      [*finest, -row.downloads, resource.id]
    end
  end
end
