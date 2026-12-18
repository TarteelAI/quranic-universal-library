# frozen_string_literal: true

module Exports
  # Each surah with the number of words in each of its ayahs (without the ayah-end marker), so the
  # image tool can offer every ayah and word without asking again.
  module Surahs
    # The Quran's text does not change while the process runs: read it once per process.
    def self.all
      @all ||= load.freeze
    end

    def self.load
      counts = Verse.order(:verse_index).pluck(:chapter_id, :words_count).group_by(&:first)
      Chapter.order(:id).pluck(:id, :name_simple).map do |id, name|
        { id: id, name: name, words: counts.fetch(id, []).map { |_, count| count.to_i } }.freeze
      end
    end
  end
end
