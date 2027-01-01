# frozen_string_literal: true

module Catalog
  # The length of the surah by surah recitations of a page, in hours, as its cards show it: one
  # query for the page, whatever is on it. The chapter files are too many to be part of the
  # fingerprint of Catalog::Derived. A recitation with a file of unknown length has none.
  module AudioHours
    def self.load(resources)
      content_ids = resources.select { |resource| resource.resource_type == 'recitation' }.map(&:resource_content_id)
      hours = Audio::ChapterAudioFile.joins(:audio_recitation)
        .where(audio_recitations: { resource_content_id: content_ids.compact })
        .group('audio_recitations.resource_content_id').having('count(*) = count(duration)').sum(:duration)
      resources.each { |resource| resource.audio_hours = hours[resource.resource_content_id]&.fdiv(3600)&.round }
    end
  end
end
