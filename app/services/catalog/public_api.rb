# frozen_string_literal: true

module Catalog
  # Public catalog JSON at /api/catalog/*.json (Api::CatalogController). Request- and session-free,
  # so every visitor gets the same response. Preloads files, blobs and licences in fixed queries.
  class PublicApi
    MANIFEST_VERSION = 1
    RECENT_CHANGES = 5

    # Fingerprint for ETag revalidation: Catalog::Derived, published files with their blobs (excluding
    # download counters), permissions, licences, resource licences, changelogs, and the deployed build.
    def self.freshness
      files = <<~SQL.squish
        SELECT md5(string_agg(row(f.id, f.downloadable_resource_id, f.name, f.file_type, f.position,
          b.id, b.filename, b.checksum, b.byte_size, b.created_at)::text, ',' ORDER BY f.id, b.id))
        FROM downloadable_files f
        JOIN active_storage_attachments a ON a.record_type = 'DownloadableFile' AND a.record_id = f.id
          AND a.name = 'file'
        JOIN active_storage_blobs b ON b.id = a.blob_id
        WHERE f.published
      SQL
      rows = ApplicationRecord.connection.select_rows(<<~SQL.squish).first
        SELECT (#{files}), #{Derived.versions(ResourcePermission, Licence, ResourceLicence, ChangeLog)}
      SQL
      [Derived.fingerprint, *rows, Previews::Card.build]
    end

    def initialize
      @catalog = Derived.current
    end

    # Every published resource, in id order.
    def index
      { resources: published.map { |resource| entry(resource) } }
    end

    # One published resource: its index entry with its files, links, licence, format doc and
    # changelog. A restricted resource's files have no download URL.
    def resource(resource)
      preload([resource])
      page = page(resource)
      entry(resource).merge(
        restriction: page.restriction, licence: ResourcePage.licence(resource)&.to_h, files: files(page),
        works_with: works_with(page), format_doc: format_doc(page.format_doc), guide_url: guide_url(resource),
        page_url: routes.catalog_resource_path(type: resource.resource_type, slug: resource.to_param),
        changelog: changes([resource]).fetch(resource.resource_content_id, []),
      )
    end

    # Starter kits with setup answers and published items (only resources with a slug).
    def kits
      by_slug = @catalog.resources.select { |resource| resource.published && resource.slug.present? }.index_by(&:slug)
      list = Kits.all.map do |kit|
        kit.to_h.slice(:key, :title, :tag, :blurb, :description).merge(
          answers: answers(kit.setup_answers),
          items: Kits.resolve(kit, by_slug).map { |entry| kit_item(entry) },
        )
      end
      { kits: list }
    end

    def setup
      vocab = { goals: GuidedSetup::GOALS, platforms: GuidedSetup::PLATFORMS, features: GuidedSetup::FEATURES,
                scripts: GuidedSetup::SCRIPTS, needs: GuidedSetup::NEEDS, }
      {
        steps: GuidedSetup::STEPS, required_steps: GuidedSetup::REQUIRED_STEPS,
        **vocab.transform_values { |map| map.values.map(&:to_h) },
        languages: GuidedSetup.languages.map(&:to_h),
        formats: Taxonomy.formats.map { |format| { key: format.key, label: format.label } },
      }
    end

    # Published resources keyed by slug for CLI lockfile verification (deterministic, no timestamp).
    def manifest
      changes = changes(published)
      resources = published.to_h do |resource|
        page = page(resource)
        fields = entry(resource).slice(:type, :name, :status, :superseded_by, :restricted, :requires, :licence)
        [resource.to_param, fields.merge(
          files: files(page),
          changelog: changes.fetch(resource.resource_content_id, []).first(RECENT_CHANGES),
        ),]
      end
      { manifest_version: MANIFEST_VERSION, resources: }
    end

    private

    def published
      @published ||= @catalog.resources.select(&:published).tap { |resources| preload(resources) }
    end

    def preload(resources)
      ActiveRecord::Associations::Preloader.new(
        records: resources,
        associations: [{ downloadable_files: { file_attachment: :blob } },
                       { resource_content: { resource_licence: :licence } },],
      ).call
    end

    def page(resource)
      ResourcePage.new(resource, viewer: nil)
    end

    def entry(resource) # rubocop:disable Metrics/AbcSize -- one resource's fields, in order
      page = page(resource)
      language = resource.language || resource.resource_content&.language
      links = links(page)
      {
        slug: resource.to_param, type: resource.resource_type, name: resource.catalog_name, summary: page.summary,
        languages: language ? [{ code: language.iso_code, name: language.name }] : [],
        granularity: resource.cardinality_type, script_family: resource.script_family,
        rendering: resource.rendering, status: resource.status, superseded_by: superseded_by(resource),
        formats: Taxonomy.formats_of(page.published_files.map(&:file_type)),
        requires: links.fetch('requires', []), pairs_with: links.fetch('pairs_with', []),
        licence: ResourcePage.licence(resource)&.name, restricted: resource.restrict_download?,
        updated_on: page.updated_on&.iso8601,
      }
    end

    # The slug of the resource that replaces this one, when that one is published.
    def superseded_by(resource)
      replacement = resource.superseded_by
      replacement.to_param if replacement&.published
    end

    def works_with(page)
      page.works_with.map do |group|
        { key: group.key, label: group.label, resources: group.links.map { |link| ref(link.resource) } }
      end
    end

    # Works-with group key => the slugs of its published resources.
    def links(page)
      page.works_with.to_h { |group| [group.key, group.links.map { |link| link.resource.to_param }] }
    end

    def ref(resource)
      { slug: resource.to_param, type: resource.resource_type, name: resource.catalog_name }
    end

    def files(page)
      restricted = page.resource.restrict_download?
      page.published_files.map { |file| file(page.resource, file, restricted) }
    end

    def file(resource, file, restricted) # rubocop:disable Metrics/AbcSize -- one file's fields, in order
      blob = file.file.blob
      fields = {
        id: file.id, name: file.name, filename: blob.filename.to_s, format: Taxonomy.format_for(file.file_type),
        file_type: file.file_type.to_s.strip, md5: ResourcePage.md5(blob), # rubocop:disable Naming/VariableNumber
        byte_size: blob.byte_size, updated_at: blob.created_at.utc.iso8601,
      }
      return fields if restricted

      fields.merge(download_url: routes.catalog_download_path(type: resource.resource_type, slug: resource.to_param,
                                                              file_id: file.id,))
    end

    # Published changelog entries of the resources' content rows, newest first: content row id =>
    # entries.
    def changes(resources)
      ChangeLog.published.where(resource_content_id: resources.filter_map(&:resource_content_id)).latest
        .group_by(&:resource_content_id).transform_values do |entries|
        entries.map do |change|
          { id: change.id, title: change.title, excerpt: change.excerpt, date: change.created_at.utc.iso8601 }
        end
      end
    end

    def format_doc(doc)
      return unless doc

      sample = doc.sample
      { schemas: doc.schemas.map { |schema| { name: schema.name, columns: schema.columns.map(&:to_h) } },
        sample: sample && { label: sample.label, language: sample.language, code: sample.code }, }
    end

    # The raw Markdown of the type's resource guide (/docs/:key.md), or nil.
    def guide_url(resource)
      key = Taxonomy::GUIDES[resource.resource_type]
      "/docs/#{key}.md" if key
    end

    def answers(answers)
      { goal: answers.goals, platform: answers.platforms, feature: answers.needed_features,
        script: answers.scripts, lang: answers.languages, }
    end

    def kit_item(entry)
      { need: entry.item.need, why: entry.item.why, resource: ref(entry.resource),
        alternative: entry.alternative && ref(entry.alternative),
        requires: links(page(entry.resource)).fetch('requires', []), }
    end

    def routes
      Rails.application.routes.url_helpers
    end
  end
end
