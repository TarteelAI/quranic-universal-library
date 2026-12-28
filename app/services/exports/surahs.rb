# frozen_string_literal: true

module Exports
  # Each surah with its name and the number of words in each of its ayahs (without the ayah-end
  # marker), so the image tool (/exports/images) can offer every ayah and word without asking again.
  module Surahs
    def self.all
      counts = Verse.order(:verse_index).pluck(:chapter_id, :words_count).group_by(&:first)
      Chapter.order(:id).pluck(:id, :name_simple).map do |id, name|
        { id: id, name: name, words: counts.fetch(id, []).map { |_, count| count.to_i } }
      end
    end
  end
end
