# frozen_string_literal: true

module Catalog
  # What a card shows of one version beyond its name: its label among the card's versions, the
  # facts of its type and, for a recitation, its timing and length. The serializers of a resource
  # (ResourceCardResource) and of a search row (SearchResultResource) share it.
  module VersionFields
    extend ActiveSupport::Concern

    # The facts a card names under its title, by type: what tells it from the other cards of the type.
    def self.facts(resource)
      family = Taxonomy.label(Taxonomy.script_families, resource.script_family)
      case resource.resource_type
      when 'quran-script' then [family, Taxonomy.label(Taxonomy.renderings, resource.rendering)]
      when 'mushaf-layout'
        [resource.catalog_lines&.then { |lines| "#{lines} lines" },
         resource.catalog_pages&.then { |pages| "#{pages.to_fs(:delimited)} pages" },]
      when 'font' then [family]
      when 'recitation' then [resource.catalog_other_riwayah]
      else []
      end.compact
    end

    class_methods do
      # `resource` turns what is serialized into its DownloadableResource.
      def version_fields(resource = :itself.to_proc) # rubocop:disable Metrics/AbcSize -- a list of attributes
        # The label of the version among those of its card (Catalog::Grouping).
        typelize version: :string
        attribute(:version) { |object| resource.call(object).catalog_version }
        typelize facts: [:string, { multi: true }]
        attribute(:facts) { |object| VersionFields.facts(resource.call(object)) }
        # The same for two packagings of one recording, which share a pill.
        typelize recording: [:string, { nullable: true }]
        attribute(:recording) { |object| resource.call(object).catalog_recording }
        typelize timing: [:string, { nullable: true, enum: Taxonomy.timings.map(&:key) }]
        attribute(:timing) { |object| resource.call(object).catalog_timing }
        # How a recitation's audio is cut: "Surah by surah" or "Ayah by ayah".
        typelize audio_files: [:string, { nullable: true }]
        attribute(:audio_files) do |object|
          row = resource.call(object)
          Taxonomy.label(Taxonomy.granularities, row.cardinality_type) if row.resource_type == 'recitation'
        end
        # The length of a surah by surah recitation in hours (Catalog::AudioHours).
        typelize hours: [:number, { nullable: true }]
        attribute(:hours) { |object| resource.call(object).audio_hours }
      end
    end
  end
end
