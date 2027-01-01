# frozen_string_literal: true

require 'csv'

module Catalog
  # What the catalog's cards group by that no row records yet: the reciter, style and riwayah of a
  # recitation and the work of a tafsir. `write` lists each missing value in a CSV file for editors
  # to review, with a proposal where the data itself holds the value (SOURCES), and `apply` stores
  # the rows an editor approved, or without `dry_run: false` only says what it would store.
  #
  # A value is stored in the `meta_data` of the catalog's row, as an editor's override of a computed
  # field (Catalog::Overrides), so the content database is never written. A row names its
  # resource by type and slug, which do not change, and both steps read only what is still missing:
  # a second `write` leaves out what was applied, and a second `apply` changes no row. A reciter, style
  # or riwayah the content row links is not missing, whatever the card shows: an override would hide it.
  #
  # A resource without a slug is left out: run catalog:backfill first.
  #
  # Nothing is guessed: a recording with no riwayah is listed without a proposal, never as Hafs.
  module BackfillManifest
    FIELDS = { 'recitation' => [:reciter, :style, :riwayah], 'tafsir' => [:group] }.freeze
    HEADERS = ['type', 'slug', 'name', 'field', 'value', 'source', 'approved'].freeze
    # What an editor writes in `approved` to have a row stored.
    APPROVED = ['yes', 'y', 'true', '1'].freeze
    # Where a proposal comes from.
    SOURCES = {
      twin: 'the same recording in its other packaging (gapless_recitation_id)',
      name: 'the reciter of this exact name',
      tag: 'the export tag of the tafsir, which its versions in other languages share',
    }.freeze

    Row = Data.define(:resource, :field, :value, :source) do
      def to_csv_row
        [resource.resource_type, resource.slug, resource.catalog_name, Overrides::KEYS.fetch(field), value,
         source && SOURCES.fetch(source), nil,]
      end
    end
    # One value stored, or to be stored: `previous` is what the `meta_data` key `field` held, nil
    # when the resource had no such key. Putting it back (or deleting the key) undoes the change.
    Change = Data.define(:type, :slug, :field, :previous, :value)
    # `skipped` says of each approved row that was not stored why not.
    Result = Data.define(:changes, :skipped)

    module_function

    # Writes the missing values to `path` and returns their Rows.
    def write(path)
      rows = missing
      CSV.open(path, 'w', write_headers: true, headers: HEADERS) { |csv| rows.each { |row| csv << row.to_csv_row } }
      rows
    end

    # A Row for each missing value of a published resource, those with a proposal first.
    def missing # rubocop:disable Metrics/AbcSize -- the resources, then a row for each missing field
      resources = DownloadableResource.published.where(resource_type: FIELDS.keys).where.not(slug: nil)
        .preload(:resource_content).order(:resource_type, :id).to_a
      proposals = Proposals.new(resources)
      links = Recitations.call(resources.map(&:resource_content_id))
      rows = resources.flat_map do |resource|
        FIELDS.fetch(resource.resource_type).filter_map do |field|
          next if recorded?(resource, field, links)

          value, source = proposals.call(resource, field)
          Row.new(resource:, field:, value:, source:)
        end
      end
      rows.partition(&:value).flatten(1)
    end

    # Whether a resource has the value: in its override, or in the link of its content row (`links`,
    # Recitations.call).
    def recorded?(resource, field, links)
      return true if resource.meta_value(Overrides::KEYS.fetch(field)).present?
      return resource.catalog_group.present? if field == :group

      links[resource.resource_content_id]&.public_send(field).present?
    end

    # Stores the approved rows of `path`, all or none, and returns the Result. With `dry_run` it writes
    # nothing and returns what a run would. A value that is recorded already is never replaced.
    def apply(path, dry_run: true)
      rows = CSV.read(path, headers: true).select { |row| APPROVED.include?(row['approved'].to_s.strip.downcase) }
      results = ApplicationRecord.transaction do
        store = Store.new(rows, dry_run:)
        rows.map { |row| store.call(row) }
      end
      Derived.reset
      changes, skipped = results.partition { |result| result.is_a?(Change) }
      Result.new(changes:, skipped:)
    end

    # Stores rows of a reviewed manifest.
    class Store
      def initialize(rows, dry_run:)
        @dry_run = dry_run
        resources = DownloadableResource.where(resource_type: FIELDS.keys, slug: rows.pluck('slug')).order(:id)
        # An editor who saves a resource in the CMS meanwhile waits, so neither loses the other's keys.
        resources = resources.lock unless dry_run
        @resources = resources.index_by { |resource| [resource.resource_type, resource.slug] }
        @links = Recitations.call(@resources.values.map(&:resource_content_id))
        @named = NamedRows.new
      end

      # The Change, or the reason there is none.
      def call(row)
        type, slug, key = row.values_at('type', 'slug', 'field')
        resource = @resources[[type, slug]]
        field = FIELDS.fetch(type, []).find { |name| Overrides::KEYS.fetch(name) == key }
        value = row['value'].to_s.squish
        previous = resource&.meta_value(key)
        reason = refusal(resource, field, value) || store(resource, key, value)
        reason ? "#{type}/#{slug} #{key}: #{reason}" : Change.new(type:, slug:, field: key, previous:, value:)
      end

      private

      # Saved with its `updated_at`, which the cached card previews follow (Previews::Card.version).
      # Returns why it cannot be saved, or nil.
      def store(resource, key, value)
        resource.meta_data = (resource.meta_data || {}).merge(key => value)
        return resource.errors.full_messages.to_sentence if resource.invalid?

        resource.save! unless @dry_run
        nil
      end

      def refusal(resource, field, value)
        return 'no such resource' unless resource
        return 'not a field of this type' unless field
        return 'no value' if value.empty?
        return 'set already' if BackfillManifest.recorded?(resource, field, @links)
        return if field == :group

        rows = @named.find(field, value)
        return if rows.one?
        return 'no row of this name' if rows.empty?

        "#{rows.size} rows have this name (ids #{rows.map(&:first).join(', ')}): link the right one in the CMS"
      end
    end

    # The values the data itself holds for the resources that miss them.
    class Proposals
      # A tafsir's export tag is its language code, then its work: "xx-tafsir-name".
      TAG = /\A[a-z]{2,3}-(?<work>tafsir-.+)\z/

      def initialize(resources)
        contents = resources.filter_map(&:resource_content)
        @surah = ::Audio::Recitation.where(resource_content_id: contents.map(&:id)).index_by(&:resource_content_id)
        @ayah = ::Recitation.where(resource_content_id: contents.map(&:id)).index_by(&:resource_content_id)
        @names = Recitations.names
        @named = NamedRows.new(@names)
        @shared = contents.filter_map { |content| work(content) }.tally.select { |_, count| count > 1 }
      end

      # [value, source], or nil.
      def call(resource, field)
        content = resource.resource_content or return
        field == :group ? group(content) : twin(content, field) || (by_name(content) if field == :reciter)
      end

      private

      def group(content)
        tag = work(content)
        [tag.tr('-', ' ').titleize, :tag] if @shared.key?(tag)
      end

      def work(content)
        content.meta_value('exported-tag').to_s[TAG, :work]
      end

      # The value of the other packaging of this recording.
      def twin(content, field)
        surah = @surah[content.id]
        ayah = @ayah[content.id]
        other = if surah then ::Recitation.find_by(gapless_recitation_id: surah.id)
                elsif ayah&.gapless_recitation_id then ::Audio::Recitation.find_by(id: ayah.gapless_recitation_id)
                end
        column = { reciter: :reciter_id, style: :recitation_style_id, riwayah: :riwayah_id }.fetch(field)
        value = other && @names[field][other[column]]
        [value.strip, :twin] if value && @named.find(field, value).one?
      end

      def by_name(content)
        rows = @named.find(:reciter, (@surah[content.id] || @ayah[content.id])&.name)
        [rows.first.last, :name] if rows.one?
      end
    end
  end
end
