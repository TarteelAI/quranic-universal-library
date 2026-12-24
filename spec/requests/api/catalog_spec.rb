# frozen_string_literal: true

# rubocop:disable Naming/VariableNumber -- md5 is a field of the JSON

require 'clone_helper'
require_relative '../../support/download_files'

# The public catalog JSON (/api/catalog/*.json, Api::CatalogController): the published catalog,
# one resource, the starter kits and the guided setup, the same for every visitor and kept by
# shared caches. Resources and files made here come from spec/support/download_files.rb.
RSpec.describe 'The public catalog JSON (/api/catalog)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers
  include ActiveSupport::Testing::TimeHelpers

  let(:resource) { create_download_resource }
  let!(:file) { create_download_file(resource) }

  def resource_path(resource, type: resource.resource_type)
    "/api/catalog/resources/#{type}/#{resource.to_param}.json"
  end

  def json
    response.parsed_body.deep_symbolize_keys
  end

  # SQL statements a block sends to either database, without schema and transaction queries.
  def queries_during(&)
    statements = []
    collector = lambda do |*, payload|
      statements << payload[:sql] unless payload[:cached] || ['SCHEMA', 'TRANSACTION'].include?(payload[:name])
    end
    ActiveSupport::Notifications.subscribed(collector, 'sql.active_record', &)
    statements
  end

  def etag_of(path)
    get path
    expect(response).to have_http_status(:ok)
    response.headers['ETag']
  end

  def attach_blob(file, checksum:)
    file.file.attach(
      ActiveStorage::Blob.create!(key: "spec-downloads/#{SecureRandom.hex}", filename: 'spec.json.zip',
                                  content_type: 'application/zip', byte_size: 7, checksum: checksum,
                                  service_name: 'qul_exports', metadata: { identified: true, analyzed: true },),
    )
  end

  def publish_change(resource, **)
    ChangeLog.create!(resource_content_id: resource.resource_content_id, user: create_account, title: 'Fixed',
                      text: '<p>Fixed</p>', excerpt: 'Fixed a word', published: true, **,)
  end

  [[], ['catalog', 'content', 'start']].each do |groups|
    describe "with QUL_PAGE_GROUPS=#{groups.join(',').presence || '(none)'}", page_groups: groups do
      it 'answers every endpoint with shareable, cookie-free JSON and a 304 for a matching ETag' do
        sign_in create_account

        {
          '/api/catalog/index.json' => ['public', 's-maxage=86400', 'stale-while-revalidate=86400'],
          resource_path(resource) => ['public', 's-maxage=86400', 'stale-while-revalidate=86400'],
          '/api/catalog/kits.json' => ['public', 's-maxage=86400', 'stale-while-revalidate=86400'],
          '/api/catalog/setup.json' => ['public', 's-maxage=86400', 'stale-while-revalidate=86400'],
          '/api/catalog/manifest.json' => ['public', 'max-age=60', 's-maxage=300', 'stale-while-revalidate=300'],
        }.each do |path, cache_parts|
          get path

          expect(response).to have_http_status(:ok), path
          expect(response.media_type).to eq('application/json')
          headers = response.headers.to_h
          expect(headers).to include('cache-control' => include(*cache_parts),
                                     'etag' => be_present, 'access-control-allow-origin' => '*',)
          expect(headers).not_to have_key('set-cookie'), path

          get path, headers: { 'If-None-Match' => headers['etag'] }
          expect(response).to have_http_status(:not_modified), path
          expect(response.headers['Set-Cookie']).to be_nil
        end
      end
    end
  end

  describe 'ETag freshness and query bounds' do
    it 'keeps ETag across downloads and rotates it on blob, changelog, or resource licence changes' do
      path = '/api/catalog/manifest.json'
      etag = etag_of(path)

      file.update_columns(download_count: file.download_count + 5,
                          anonymous_download_count: file.anonymous_download_count + 3,)
      expect(etag_of(path)).to eq(etag)

      attach_blob(file, checksum: 'bmV3')
      replaced = etag_of(path)
      expect(replaced).not_to eq(etag)
      expect(response.parsed_body.dig('resources', resource.to_param, 'files').sole)
        .to include('md5' => '6e6577', 'byte_size' => 7, 'updated_at' => file.reload.file.blob.created_at.utc.iso8601)

      file.file.blob.update_columns(filename: 'renamed.json.zip')
      renamed = etag_of(path)
      expect(renamed).not_to eq(replaced)
      expect(response.parsed_body.dig('resources', resource.to_param, 'files').sole)
        .to include('filename' => 'renamed.json.zip')

      change = publish_change(resource)
      changed = etag_of(path)
      expect(changed).not_to eq(renamed)
      expect(response.parsed_body.dig('resources', resource.to_param, 'changelog').first).to include('id' => change.id)

      licence = Licence.create!(name: 'Spec CC0', title: 'Spec CC0')
      ResourceLicence.create!(resource_content_id: resource.resource_content_id, licence:, published: true)
      expect(etag_of(path)).not_to eq(changed)
      expect(response.parsed_body.dig('resources', resource.to_param, 'licence')).to eq('Spec CC0')
    end

    ['/api/catalog/index.json', '/api/catalog/manifest.json'].each do |path|
      it "runs a fixed number of queries for #{path} whatever the catalog size" do
        get path # loads the code and the schema
        Catalog::Derived.latest = nil
        all = queries_during { get path }.size
        expect(response.parsed_body['resources'].size).to be > 100

        kept = DownloadableResource.published.order(:id).limit(3).pluck(:id)
        DownloadableResource.published.where.not(id: kept).update_all(published: false)
        few = queries_during { get path }.size

        expect(response.parsed_body['resources'].size).to eq(3)
        expect(all).to be_between(few - 2, few + 2)
        expect(all).to be <= 25
      end
    end
  end

  describe 'GET /api/catalog/index.json' do
    it 'lists every published resource of every type, and no unpublished one' do
      unpublished = create_download_resource(published: false)
      restricted = create_download_resource(restricted: true)

      get '/api/catalog/index.json'

      resources = json[:resources]
      expect(resources.pluck(:slug)).to match_array(DownloadableResource.published.map(&:to_param))
      expect(resources.pluck(:type).uniq).to match_array(DownloadableResource.published.distinct.pluck(:resource_type))
      expect(resources.pluck(:type).uniq).to all(be_in(DownloadableResource::RESOURCE_TYPES))
      expect(resources.pluck(:slug)).not_to include(unpublished.to_param)
      expect(resources.find { |entry| entry[:slug] == restricted.to_param }).to include(restricted: true)
      expect(resources.find { |entry| entry[:slug] == resource.to_param }).to eq(
        slug: resource.to_param, type: 'tafsir', name: resource.catalog_name, summary: resource.summary,
        languages: [{ code: resource.resource_content.language.iso_code,
                      name: resource.resource_content.language.name, }],
        granularity: '1_ayah', script_family: resource.script_family, rendering: resource.rendering,
        status: resource.status, superseded_by: nil, formats: ['json'], requires: [], pairs_with: [],
        licence: nil, restricted: false, updated_on: file.file.blob.created_at.to_date.iso8601,
      )
    end
  end

  describe 'GET /api/catalog/resources/:type/:slug.json' do
    it "gives the resource's files with their blob facts, download URL, format doc, guide and changelog" do
      older = publish_change(resource, title: 'First', created_at: Time.utc(2026, 1, 2))
      newer = publish_change(resource, created_at: Time.utc(2026, 3, 4, 5, 6, 7))
      publish_change(resource, published: false)
      blob = file.file.blob

      get resource_path(resource)

      expect(json).to include(slug: resource.to_param, type: 'tafsir', restricted: false, restriction: nil,
                              licence: nil, works_with: [], guide_url: '/docs/resource-tafsirs.md',
                              page_url: "/resources/tafsir/#{resource.to_param}",)
      expect(json[:files]).to eq(
        [{ id: file.id, name: 'spec.json', filename: 'spec.json.zip', format: 'json', file_type: 'json',
           md5: '73706563', byte_size: 1, updated_at: blob.created_at.utc.iso8601,
           download_url: "/resources/tafsir/#{resource.to_param}/download/#{file.id}", }],
      )
      expect(json[:format_doc][:schemas].first).to include(name: 'SQLite columns')
      expect(json[:format_doc][:sample]).to include(label: 'JSON', code: start_with('{'))
      expect(json[:changelog]).to eq(
        [{ id: newer.id, title: 'Fixed', excerpt: 'Fixed a word', date: '2026-03-04T05:06:07Z' },
         { id: older.id, title: 'First', excerpt: 'Fixed a word', date: '2026-01-02T00:00:00Z' },],
      )
    end

    it 'gives a nil md5 for a blob without a checksum' do
      file.file.blob.update_columns(checksum: '')

      get resource_path(resource)

      expect(json[:files].first).to include(md5: nil)
    end

    it 'gives a restricted resource its files without a download URL' do
      restricted = create_download_resource(restricted: true)
      create_download_file(restricted)

      get resource_path(restricted)

      expect(json).to include(restricted: true, restriction: be_present)
      expect(json[:files].size).to eq(1)
      expect(json[:files].first).not_to have_key(:download_url)
    end

    it 'is a JSON 404 for an unpublished resource, a wrong type, an id URL and an unknown slug' do
      unpublished = create_download_resource(published: false)

      [resource_path(unpublished), resource_path(resource, type: 'translation'),
       "/api/catalog/resources/tafsir/#{resource.id}.json", '/api/catalog/resources/tafsir/no-such-slug.json',]
        .each do |path|
        get path
        expect(response).to have_http_status(:not_found), path
        expect(json).to eq(error: 'not_found')
        expect(response.headers['Access-Control-Allow-Origin']).to eq('*')
      end
    end
  end

  describe 'GET /api/catalog/kits.json' do
    # The test clone has no catalog backfill, which gives every resource its slug.
    before { Catalog::Backfill.run }

    # Kits look alternatives up by slug, and an item with none looks up nil: a published resource
    # with no slug must not answer it.
    it 'gives an item with no alternative none, not a published resource that has no slug' do
      slugless = create_download_resource.tap { |record| record.update_columns(slug: nil) }
      get '/api/catalog/kits.json'

      items = json[:kits].flat_map { |kit| kit[:items] }
      expect(items.find { |entry| entry[:resource][:slug] == 'qpc-v2-font' }).to include(alternative: nil)
      expect(items.flat_map { |entry| [entry[:resource], entry[:alternative]] }.compact.pluck(:slug))
        .not_to include(slugless.to_param)
    end

    it 'gives each kit with its setup answers and its published items, with what each requires' do
      get '/api/catalog/kits.json'

      kits = json[:kits]
      expect(kits.pluck(:key)).to eq(Kits.all.map(&:key))
      expect(kits).to all(include(items: be_present))
      kit = kits.first
      madani, = Kits.all
      expect(kit).to include(answers: include(goal: ['reader'], script: ['madani'], lang: ['en']))
      expect(kit[:items].map { |item| item[:resource][:slug] }).to eq(madani.items.map(&:resource))
      expect(kit[:items]).to all(include(need: be_present, why: be_present, requires: be_an(Array),
                                         resource: include(slug: be_present, type: be_present, name: be_present),))
      layout, alternative = DownloadableResource.where(
        slug: ['kfgqpc-v2-layout-1421h-print', 'digital-khatt-kfgqpc-v2-1421h-print-layout'],
      ).in_order_of(:slug, ['kfgqpc-v2-layout-1421h-print', 'digital-khatt-kfgqpc-v2-1421h-print-layout'])
      expect(kit[:items].first).to eq(
        need: 'Page layout', why: madani.items.first.why, requires: ['qpc-v2-font'],
        resource: { slug: layout.slug, type: layout.resource_type, name: layout.catalog_name },
        alternative: { slug: alternative.slug, type: alternative.resource_type, name: alternative.catalog_name },
      )
      published = DownloadableResource.published.pluck(:slug)
      expect(kits.flat_map { |entry| entry[:items].map { |item| item[:resource][:slug] } }).to all(be_in(published))
    end

    it 'does not preload file blobs or licences' do
      get '/api/catalog/kits.json' # warm schema/derived cache
      statements = queries_during { get '/api/catalog/kits.json' }

      expect(statements.grep(/SELECT "(?:active_storage_blobs|active_storage_attachments|resource_licences)"/))
        .to be_empty
    end
  end

  describe 'GET /api/catalog/setup.json' do
    it "gives the guided setup's vocabulary and the catalog's languages" do
      get '/api/catalog/setup.json'

      expect(json).to include(steps: GuidedSetup::STEPS, required_steps: GuidedSetup::REQUIRED_STEPS)
      expect(json[:goals].pluck(:key)).to eq(GuidedSetup::GOALS.keys)
      expect(json[:platforms].first).to eq(key: 'web', label: 'Web', hint: 'JSON files', formats: ['json'])
      expect(json[:needs].pluck(:key)).to eq(GuidedSetup::NEEDS.keys)
      expect(json[:languages]).to include(include(key: 'en', name: 'English', count: be_positive))
    end
  end

  describe 'GET /api/catalog/manifest.json' do
    let(:manifest) { '/api/catalog/manifest.json' }

    it 'keys every published resource by slug with its files, and gives restricted files no download URL' do
      unpublished = create_download_resource(published: false)
      restricted = create_download_resource(restricted: true)
      create_download_file(restricted)
      change = publish_change(resource, created_at: Time.utc(2026, 3, 4))

      get manifest

      expect(json[:manifest_version]).to eq(1)
      resources = response.parsed_body['resources']
      expect(resources.keys).to match_array(DownloadableResource.published.map(&:to_param))
      expect(resources).not_to have_key(unpublished.to_param)
      expect(resources[resource.to_param].deep_symbolize_keys).to eq(
        type: 'tafsir', name: resource.catalog_name, status: resource.status, superseded_by: nil, restricted: false,
        requires: [], licence: nil,
        files: [{ id: file.id, name: 'spec.json', filename: 'spec.json.zip', format: 'json', file_type: 'json',
                  md5: '73706563', byte_size: 1, updated_at: file.file.blob.created_at.utc.iso8601,
                  download_url: "/resources/tafsir/#{resource.to_param}/download/#{file.id}", }],
        changelog: [{ id: change.id, title: 'Fixed', excerpt: 'Fixed a word', date: '2026-03-04T00:00:00Z' }],
      )
      expect(resources[restricted.to_param]).to include('restricted' => true)
      expect(resources[restricted.to_param]['files'].sole).not_to have_key('download_url')
    end

    it 'names a replacement only when it is published, as the index and the resource do' do
      replacement = create_download_resource
      draft = create_download_resource(published: false)
      old = create_download_resource
      override_catalog(resource, 'superseded-by' => replacement.to_param)
      override_catalog(old, 'superseded-by' => draft.to_param)

      get manifest
      resources = json[:resources]
      expect(resources[resource.to_param.to_sym]).to include(status: 'superseded', superseded_by: replacement.to_param)
      expect(resources[old.to_param.to_sym]).to include(status: 'superseded', superseded_by: nil)
      get '/api/catalog/index.json'
      expect(json[:resources].find { |entry| entry[:slug] == old.to_param }).to include(superseded_by: nil)
      get resource_path(old)
      expect(json).to include(superseded_by: nil)
    end

    it 'gives the latest changelog entries of each resource, newest first' do
      ids = Array.new(7) { |day| publish_change(resource, created_at: Time.utc(2026, 1, day + 1)).id }

      get manifest

      expect(response.parsed_body.dig('resources', resource.to_param, 'changelog').pluck('id'))
        .to eq(ids.reverse.first(Catalog::PublicApi::RECENT_CHANGES))
    end

    it 'gives the same body and ETag for the same catalog, with no generation time in it' do
      get manifest
      body = response.body
      etag = response.headers['ETag']
      Catalog::Derived.latest = nil

      travel(2.seconds) { get manifest }

      expect(response.body).to eq(body)
      expect(response.headers['ETag']).to eq(etag)
    end
  end
end
# rubocop:enable Naming/VariableNumber
