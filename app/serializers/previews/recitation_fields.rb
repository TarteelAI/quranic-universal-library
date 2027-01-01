# frozen_string_literal: true

module Previews
  # What the detail page's player and a card's both need of a recitation (Previews::Recitation).
  module RecitationFields
    extend ActiveSupport::Concern

    class_methods do
      def recitation_fields
        typelize granularity: [:string, { enum: ['surah', 'ayah'] }],
                 highlights: :boolean, timing: [:string, { enum: Catalog::Taxonomy.timings.map(&:key) }],
                 hafs: :boolean, riwayah: [:string, { nullable: true }],
                 tracks: [:string, { multi: true }], durations: 'Array<number | null>'
        attributes :granularity, :highlights, :timing, :hafs, :riwayah, :tracks, :durations

        one :surah, resource: ScriptSurahResource
        typelize font: { nullable: true }
        one :font, resource: FontFilesResource
      end
    end
  end
end
