# frozen_string_literal: true

module Catalog
  # The catalog fields no column holds, computed from the whole catalog when a page is read:
  # display name, script family, rendering, lifecycle status and replacement, the summary of a
  # resource without one, the links between resources with their type, and what the catalog's cards
  # group and filter by (the group and version label, a recitation's timing level, style and
  # riwayah, a font's use, a layout's lines). The rules are Catalog::Inference, Catalog::Grouping and
  # Catalog::DisplayNames; this class loads their facts and applies them in the order each needs
  # the others.
  #
  # An editor overrides a value with a key in the resource's `meta_data` (Catalog::Overrides). A valid
  # override wins over the computed value, and the rules that read the field read the override.
  #
  # The catalog is a few hundred rows over two databases. Each request reads its fingerprint
  # (`fingerprint`, one query per database) and uses the values this process last computed when
  # the fingerprint is the same; otherwise it loads the catalog in a fixed number of queries and
  # computes them again (DECISIONS.md). The resources themselves are loaded per request, only
  # when a caller asks for them or for links. A DownloadableResource reads its fields from
  # `current` (CatalogFields), so callers use `resource.status` and need not know about this class.
  class Derived
    SCRIPT_FAMILIES = ['madani', 'indopak', 'other'].freeze
    RENDERINGS = ['unicode_font', 'glyph_page', 'image', 'svg'].freeze
    STATUSES = ['stable', 'beta', 'legacy', 'superseded'].freeze
    OLDER = ['legacy', 'superseded'].freeze
    RELATION_TYPES = ['requires', 'pairs_with'].freeze

    OVERRIDES = Overrides::KEYS

    # `superseded_by_id` is the replacement's id or nil (CatalogFields#superseded_by finds it).
    # `group` (Grouping::Group) and `version` are the card a resource is on and its label there, nil
    # without a group. `recording` is shared by two packagings of one recitation, and `clips_of` is the id
    # of the published gapless resource that a recitation in ayah files has the clips of: the catalog
    # lists that one alone. `style`, `riwayah`
    # and `arabic_names` are names, and `other_riwayah` is the riwayah when it is not Hafs; `timing`,
    # `font_use` and `lines` nil where they do not apply.
    Values = Struct.new(:display_name, :script_family, :rendering, :status, :superseded_by_id, :group, :version,
                        :recording, :clips_of, :timing, :style, :riwayah, :other_riwayah, :font_use, :lines, :pages,
                        :arabic_names, keyword_init: true,)
    DEFAULTS = Values.new(status: 'stable', arabic_names: [].freeze).freeze

    # A link between two resources (DownloadableResource). `id` is the row's id; a requires-link
    # the data implies but no row holds has none.
    Link = Data.define(:id, :source, :target, :relation_type) do
      def requires? = relation_type == 'requires'
    end

    # What the rules compute, as ids and strings, so one request's can serve the next: resource
    # id => Values, => summary and => tag names, each link as [row id, source id, target id,
    # relation type], the ids of the resources links and replacements name, and the text the catalog
    # search matches each resource by (SearchText::Keys).
    Snapshot = Data.define(:values, :summaries, :tags, :links, :referenced, :texts)

    # Holds one request's (or job's) catalog; Rails resets it between requests.
    class Current < ActiveSupport::CurrentAttributes
      attribute :catalog
    end

    # How long a process keeps a Snapshot whose fingerprint still matches. Only the timing levels can be
    # older than the fingerprint says: audio segments are not in it.
    MAX_AGE = 1.hour

    # [fingerprint, when, Snapshot] last computed in this process.
    @latest = nil
    class << self
      attr_accessor :latest
    end

    def self.current
      Current.catalog ||= new
    end

    # Forgets the request's catalog, so the next read checks the fingerprint again.
    def self.reset
      Current.catalog = nil
    end

    # The state of the rows the values are computed from, or nil inside a transaction that has
    # written on either database (a second write there to a row it already wrote leaves `xmin` as it was). Per table,
    # the count and the sum of `xmin`, the transaction that wrote each row version, change with
    # any insert, update or delete, whether it sets `updated_at` or not. A download rewrites its
    # file's counters, so for files only the published (resource, file type) pairs count. Of the
    # ayah audio files and the translated names, both large, only the rows the fields read count.
    # Audio segments are left out (DECISIONS.md): a recitation's new segments show once another
    # catalog row changes, and after MAX_AGE at the latest.
    def self.fingerprint
      tables = versions(DownloadableResource, DownloadableResourceTagging, DownloadableResourceTag,
                        DownloadableRelatedResource,)
      cms = ApplicationRecord.connection.select_rows(<<~SQL.squish).first
        SELECT txid_current_if_assigned(), #{tables},
          (SELECT md5(string_agg(downloadable_resource_id || '/' || coalesce(file_type, ''), ',' ORDER BY id))
           FROM downloadable_files WHERE published)
      SQL
      return if cms.first

      content = QulQuranRecord.connection.select_rows(content_fingerprint_sql).first
      cms.drop(1) + content.drop(1) unless content.first
    end

    def self.content_fingerprint_sql
      content = versions(ResourceContent, Language, Mushaf, Recitation, ::Audio::Recitation, RecitationStyle,
                         Reciter, Riwayah, AudioFile.where(verse_id: Recitations::SAMPLE_VERSE_ID), arabic_names,)
      "SELECT txid_current_if_assigned(), #{content}"
    end

    # Of each model or relation, the count and the sum of `xmin` of its rows.
    def self.versions(*relations)
      relations.map do |relation|
        "(#{relation.unscope(:order).select("count(*) || ':' || coalesce(sum(xmin::text::bigint), 0)").to_sql})"
      end.join(', ')
    end

    # The Arabic names editors gave content rows ("تفسير ابن كثير"), which the search reads.
    def self.arabic_names
      TranslatedName.where(resource_type: 'ResourceContent', language: Language.where(iso_code: 'ar'))
    end

    def initialize
      fingerprint = self.class.fingerprint
      known, at, snapshot = self.class.latest
      @snapshot = if fingerprint && known == fingerprint && at > MAX_AGE.ago
                    snapshot
                  else
                    compute.tap { |fresh| self.class.latest = [fingerprint, Time.current, fresh].freeze if fingerprint }
                  end
    end

    # The fields of a resource. One this catalog does not hold (a new record) has its name, the
    # default status and nothing else.
    def of(resource)
      @snapshot.values[resource.id] || DEFAULTS.dup.tap do |values|
        values.display_name = values.version = resource.name
      end
    end

    # One plain sentence for a resource with no summary of its own (Inference.summary).
    def summary(resource)
      @snapshot.summaries[resource.id]
    end

    # The names of the resource's tags.
    def tag_names(resource)
      @snapshot.tags.fetch(resource.id, [])
    end

    # The text the search matches a resource of the catalog by (SearchText::Keys).
    def search_text(resource)
      @snapshot.texts.fetch(resource.id)
    end

    # The resource that replaces this one, or nil.
    def superseded_by(resource)
      of(resource).superseded_by_id&.then { |id| by_id[id] }
    end

    # The recitations in ayah files that hold the clips of this one, and the gapless recitation that this
    # one holds the clips of, or nil.
    def clips_of(resource)
      @snapshot.values.filter_map { |id, values| by_id[id] if values.clips_of == resource.id }
    end

    def gapless_of(resource)
      of(resource).clips_of&.then { |id| by_id[id] }
    end

    # The ids of every resource the catalog lists with its gapless recitation.
    def clip_ids
      @snapshot.values.filter_map { |id, values| id if values.clips_of }
    end

    # Links the resource holds, and links other resources hold to it, in row order. A link with
    # a missing end is skipped, and so is a repeat of a pair (the oldest row counts).
    def links_from(resource) = links.select { |link| link.source.id == resource.id }
    def links_to(resource) = links.select { |link| link.target.id == resource.id }

    # The resources in id order, with their content rows and languages, loaded on first use.
    def resources
      @resources ||= load_resources
    end

    private

    # Without the resources loaded, only those that links and replacements name, as plain rows.
    def by_id
      @by_id ||= (@resources || DownloadableResource.where(id: @snapshot.referenced).order(:id).to_a).index_by(&:id)
    end

    def links
      @links ||= @snapshot.links.filter_map do |id, source, target, relation_type|
        next unless by_id.key?(source) && by_id.key?(target)

        Link.new(id: id, source: by_id[source], target: by_id[target], relation_type: relation_type)
      end
    end

    def compute # rubocop:disable Metrics/AbcSize -- the snapshot's parts, in the order they need each other
      @tags = DownloadableResourceTagging.joins(:downloadable_resource_tag).order(:id)
        .pluck(:downloadable_resource_id, 'downloadable_resource_tags.name')
        .group_by(&:first).transform_values { |rows| rows.map(&:last).freeze }
      overrides = Overrides.new(resources)
      @overrides = resources.to_h { |resource| [resource.id, overrides.of(resource)] }
      @names = DisplayNames.call(resources, @overrides.transform_values { |values| values[:display_name] }.compact)
      @rows = stored_links
      @facts = load_facts
      values = derive
      summaries = @facts.transform_values { |facts| Inference.summary(facts)&.freeze }
      links = link_rows
      referenced = links.flat_map { |link| link[1, 2] } + values.values.filter_map(&:superseded_by_id)
      referenced = (referenced + @clips.to_a.flatten).uniq
      Snapshot.new(values: values.freeze, summaries: summaries.freeze, tags: @tags.freeze, links: links.freeze,
                   referenced: referenced.freeze, texts: search_texts(values).freeze,)
    end

    def search_texts(values)
      resources.to_h do |resource|
        formats = Taxonomy.formats_of(@facts[resource.id].formats)
        [resource.id, SearchText.call(resource, values[resource.id], tags: @tags.fetch(resource.id, []), formats:)]
      end
    end

    # The languages of both rows are read together, in one query.
    def load_resources
      resources = DownloadableResource.order(:id).preload(:resource_content).to_a
      records = resources + resources.filter_map(&:resource_content)
      ActiveRecord::Associations::Preloader.new(records:, associations: :language).call
      resources
    end

    # [source id, target id, row id] of each usable link row.
    def stored_links
      DownloadableRelatedResource.order(:id).pluck(:downloadable_resource_id, :related_resource_id, :id)
        .select { |source, target, _| by_id.key?(source) && by_id.key?(target) }
        .uniq { |source, target, _| [source, target] }
    end

    def load_facts # rubocop:disable Metrics/AbcSize, Metrics/CyclomaticComplexity, Metrics/PerceivedComplexity -- the facts' queries, each keyed by resource
      formats = DownloadableFile.where(published: true).pluck(:downloadable_resource_id, :file_type)
        .group_by(&:first).transform_values { |rows| rows.map(&:last) }
      mushafs = MushafLayouts::Page.mushafs_for(resources.select(&:mushaf_layout?))
      @recitations = load_recitations
      @arabic_names = self.class.arabic_names.pluck(:resource_id, :name).group_by(&:first)
        .transform_values { |rows| rows.map(&:last) }
      linked = @rows.group_by(&:first).transform_values { |rows| rows.map { |row| row[1] } }

      resources.to_h do |resource|
        fonts = linked.fetch(resource.id, []).select { |id| by_id[id].resource_type == 'font' }
        [resource.id, facts(resource, formats.fetch(resource.id, []), mushafs[resource.id], fonts)]
      end
    end

    # Content id => what the content database knows of the recitation, with an editor's overrides.
    def load_recitations
      rows = resources.select { |resource| resource.resource_type == 'recitation' }
      recitations = Recitations.call(rows.map(&:resource_content_id))
      rows.each do |resource|
        links = @overrides[resource.id].slice(*Recitations::NAMED.keys)
        content_id = resource.resource_content_id
        recitations[content_id] = recitations[content_id].with(**links) if links.any? && recitations.key?(content_id)
      end
      recitations
    end

    def facts(resource, formats, mushaf, linked_fonts)
      content = resource.resource_content

      Inference::Facts.new(
        id: resource.id, type: resource.resource_type, type_label: Taxonomy.type(resource.resource_type)&.label,
        name: resource.name, cardinality: resource.cardinality_type, published: resource.published,
        language: (resource.language || content&.language)&.name.to_s.split(',').first,
        tags: @tags.fetch(resource.id, []), formats: formats, requires: [],
        linked_fonts: linked_fonts, **script_facts(resource, content, mushaf),
      )
    end

    def script_facts(resource, content, mushaf) # rubocop:disable Metrics/AbcSize -- the meta keys of each type, side by side
      meta = ->(key) { content&.meta_value(key).presence }

      case resource.resource_type
      when 'quran-script'
        { text_types: [meta['text-type']].compact, font_codes: [meta['font'], meta['font-face']].compact }
      when 'mushaf-layout'
        { text_types: [meta['text-type']].compact, font_codes: [mushaf&.default_font_name].compact,
          mushaf: mushaf && Inference::Mushaf.new(font: mushaf.default_font_name, pages: mushaf.pages_count,
                                                  lines: mushaf.lines_per_page,), }
      when 'font'
        { text_types: [resource.meta_value('script'), meta['script']].compact_blank,
          font_codes: [resource.meta_value('font-face'), meta['font-face'], meta['font-path']].compact_blank,
          per_page: Fonts::UrlResolver::FORMATS.keys.any? { |format| File.basename(meta[format].to_s) == format },
          svg: meta['svg-template'].present?, labels: meta['tags'].to_s.split(',').map { |tag| tag.strip.downcase }, }
      else
        { text_types: [], font_codes: [] }
      end
    end

    # Each rule reads what the rules before it set on the facts, so the order matters: script
    # family and rendering, then status, then the required font.
    def derive # rubocop:disable Metrics/AbcSize, Metrics/CyclomaticComplexity, Metrics/PerceivedComplexity -- the rules in the order they depend on each other
      catalog = @facts.values
      catalog.each do |facts|
        override = @overrides[facts.id]
        facts.script_family = override[:script_family] || Inference.script_family(facts)
        facts.rendering = override[:rendering] || Inference.rendering(facts)
      end
      replacements = catalog.to_h { |facts| [facts.id, lifecycle(facts, catalog)] }
      groups, versions = group_versions(catalog)
      current = resources.select { |resource| resource.published && !@facts[resource.id].status.in?(OLDER) }
      @clips = Recitations.clips(resources.select(&:published), current, @recitations)
      fonts = catalog.select { |facts| facts.type == 'font' }
      catalog.each { |facts| facts.requires = [Inference.required_font(facts, fonts)].compact }

      catalog.to_h do |facts|
        [facts.id, Values.new(
          display_name: @names.fetch(facts.id), script_family: facts.script_family, rendering: facts.rendering,
          status: facts.status, superseded_by_id: replacements[facts.id]&.id, group: groups[facts.id],
          version: versions[facts.id], font_use: Inference.font_use(facts), lines: facts.mushaf&.lines,
          pages: facts.mushaf&.pages, clips_of: @clips[facts.id], **recitation_values(facts.id),
        ).freeze,]
      end
    end

    def recitation_values(id)
      content_id = by_id[id].resource_content_id
      recitation = @recitations[content_id]
      names = @arabic_names.fetch(content_id, []) + (recitation&.arabic_names || [])
      timing = recitation&.timing
      # The letters are those of the Hafs text, so they are never offered with another riwayah.
      timing = 'word' if timing == 'letter' && recitation.other_riwayah
      { recording: recitation&.recording, timing:, style: recitation&.style,
        riwayah: recitation&.riwayah, other_riwayah: recitation&.other_riwayah, arabic_names: names.uniq.freeze, }
    end

    # Resource id => its Grouping::Group, and => its label in it. The labels are numbered over the
    # published members, so a filter never renames a version.
    def group_versions(catalog) # rubocop:disable Metrics/AbcSize -- the groups, then the labels in each
      facts = catalog.map { |resource| grouping_facts(resource) }
      groups = facts.to_h { |member| [member.id, Grouping.group(member)] }
      labels = facts.select { |member| groups[member.id] && by_id[member.id].published }
        .group_by { |member| groups[member.id].key }.values
        .reduce({}) { |all, members| all.merge(Grouping.labels(members)) }
      # A resource without a group still says what it is, under its name.
      labels = facts.to_h { |member| [member.id, labels[member.id] || Grouping.label(member, sole_word: true)] }
      [groups, labels]
    end

    def grouping_facts(facts) # rubocop:disable Metrics/AbcSize -- the facts of each type, side by side
      resource = by_id[facts.id]
      content = resource.resource_content
      language = resource.language || content&.language
      meta = ->(key) { content&.meta_value(key).presence }
      Grouping::Facts.new(
        id: facts.id, type: facts.type, name: facts.name, cardinality: facts.cardinality,
        older: OLDER.include?(facts.status), recitation: @recitations[resource.resource_content_id],
        language: language && [language.iso_code.presence || "language-#{language.id}", language.name.split(',').first],
        text_type: meta['text-type'], riwayah: meta['qirat'], mukhtasar: meta['mukhtasar'] == 'yes',
        **@overrides[facts.id].slice(:group, :version),
      )
    end

    # Sets the status on the facts and returns the replacement (a resource) or nil. A status
    # override wins; a replacement override alone makes the resource superseded.
    def lifecycle(facts, catalog)
      override = @overrides[facts.id]
      inferred, inferred_by = Inference.status(facts, catalog)
      facts.status = override[:status] || ('superseded' if override[:superseded_by]) || inferred || 'stable'

      override[:superseded_by] || (by_id[inferred_by] if facts.status == 'superseded')
    end

    # [row id, source id, target id, relation type] of each link: the usable rows, then the
    # requires-links the data implies that no row holds.
    def link_rows
      requires = @facts.transform_values { |facts| facts.requires.first }.compact
      stored = @rows.map do |source, target, id|
        [id, source, target, requires[source] == target ? 'requires' : 'pairs_with']
      end
      implied = requires.to_a - @rows.map { |row| row.first(2) }
      stored + implied.map { |source, target| [nil, source, target, 'requires'] }
    end
  end
end
