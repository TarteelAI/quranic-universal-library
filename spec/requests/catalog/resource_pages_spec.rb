# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

RSpec.describe 'Resource detail pages (/resources/:type/:slug)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  def page_path(resource, query = nil)
    ["/resources/#{resource.resource_type}/#{resource.to_param}", query].compact.join('?')
  end

  def props
    inertia.props.deep_symbolize_keys
  end

  def html
    response.parsed_body
  end

  # A published resource on a content row of its own, with two files: JSON and SQLite.
  let(:resource) { create_download_resource }
  let!(:json_file) { create_download_file(resource) }
  let!(:sqlite_file) do
    resource.downloadable_files.create!(name: 'spec.sqlite', file_type: 'simple.sqlite').tap do |file|
      file.file.attach(
        ActiveStorage::Blob.create!(key: "spec-downloads/#{SecureRandom.hex}", filename: 'spec.sqlite.zip',
                                    content_type: 'application/octet-stream', byte_size: 5_242_880,
                                    checksum: '1B2M2Y8AsgTpgAmY7PhCfg==', service_name: 'qul_exports',
                                    metadata: { identified: true, analyzed: true },),
      )
    end
  end

  describe 'the new pages' do
    it 'renders every published resource on the clone with SSR, including the ones with data errors' do
      resources = DownloadableResource.published.where.not(id: resource.id).includes(:downloadable_files).to_a
      contents = ResourceContent.where(id: resources.map(&:resource_content_id)).index_by(&:id)
      layouts = resources.select(&:mushaf_layout?)
      mushafs = MushafLayouts::Page.mushafs_for(layouts)
      cases = {
        'no files' => resources.select { |r| r.downloadable_files.none?(&:published) },
        'unapproved content rows' => resources.select { |r| contents[r.resource_content_id]&.approved == false },
        'blank content names' => resources.select { |r| contents[r.resource_content_id]&.name.blank? },
        'no word rows' => layouts.select { |r| mushafs[r.id] && !MushafWord.exists?(mushaf_id: mushafs[r.id].id) },
      }
      cases.each { |name, rows| expect(rows).not_to be_empty, "no published resource with #{name} on the clone" }

      statuses = {}
      SsrServer.with_ssr do
        resources.each do |r|
          get page_path(r)
          statuses[r.id] = response.status
          expect(response.body).to include('data-server-rendered="true"'), "#{r.id} was not server-rendered"
        end
      end

      expect(statuses.values.tally).to eq(200 => resources.size)
      puts "\n    Swept #{resources.size} published resources: all 200 with SSR " \
           "(#{cases.map { |name, rows| "#{rows.size} with #{name}" }.join(', ')})"
      cases.each_value { |rows| expect(statuses.values_at(*rows.map(&:id))).to all(eq(200)) }
    end

    describe 'URLs' do
      it 'redirects an id URL and a wrong-type URL to the slug URL with a 301, keeping the query' do
        get "/resources/#{resource.resource_type}/#{resource.id}?tab=data"
        expect(response).to have_http_status(:moved_permanently)
        expect(response).to redirect_to("/resources/tafsir/#{resource.slug}?tab=data")

        get "/resources/translation/#{resource.slug}"
        expect(response).to have_http_status(:moved_permanently)
        expect(response).to redirect_to("/resources/tafsir/#{resource.slug}")
      end

      it 'redirects the old tab and copyright URLs to the page and the tab that holds what they showed' do
        { 'docs' => '?tab=docs', 'licence' => '?tab=licence', 'ligatures' => '?view=ligatures',
          'glyphs' => '?view=glyphs', }.each do |old, query|
          get "/resources/tafsir/#{resource.id}/#{old}"
          expect(response).to have_http_status(:moved_permanently)
          expect(response).to redirect_to("/resources/tafsir/#{resource.slug}#{query}")
        end

        get "/resources/#{resource.id}/copyright"
        expect(response).to redirect_to("/resources/tafsir/#{resource.slug}?tab=licence")

        get "/resources/tafsir/#{resource.id}/ligatures?page=3&tab=docs"
        expect(response).to redirect_to("/resources/tafsir/#{resource.slug}?page=3&tab=docs&view=ligatures")
        get "/resources/#{resource.id}/copyright?page=3&tab=docs"
        expect(response).to redirect_to("/resources/tafsir/#{resource.slug}?page=3&tab=licence")
      end

      it 'serves a resource without a slug at its id URL' do
        resource.update_columns(slug: nil)

        get "/resources/tafsir/#{resource.id}"

        expect(response).to have_http_status(:ok)
        expect(inertia).to render_component('catalog/ResourcePage')
      end

      it 'downloads the file of a resource without a slug from its id URL', download_mode: 'public' do
        resource.update_columns(slug: nil)

        get "/resources/tafsir/#{resource.id}/download/#{json_file.id}"

        expect(response).to have_http_status(:found)
        expect(json_file.reload.anonymous_download_count).to eq(1)
      end

      it 'gives the 404 page for an unknown slug and for an unpublished resource' do
        get '/resources/tafsir/no-such-resource'
        expect(response).to have_http_status(:not_found)
        expect(inertia).to render_component('errors/ErrorPage')

        resource.update!(published: false)
        get "/resources/tafsir/#{resource.slug}"
        expect(response).to have_http_status(:not_found)
        expect(inertia).to render_component('errors/ErrorPage')
      end
    end

    it 'lists each file with its stored name, format label, stored byte size and MD5 checksum in hex' do
      get page_path(resource)

      expect(inertia).to render_component('catalog/ResourcePage')
      expect(props[:files]).to eq(
        [
          { id: json_file.id, name: 'json', filename: 'spec.json.zip', format: 'json', formatLabel: 'JSON', byteSize: 1,
            md5: Base64.decode64('c3BlYw==').unpack1('H*'), }, # rubocop:disable Naming/VariableNumber
          { id: sqlite_file.id, name: 'simple.sqlite', filename: 'spec.sqlite.zip', format: 'sqlite',
            formatLabel: 'SQLite', byteSize: 5_242_880,
            md5: 'd41d8cd98f00b204e9800998ecf8427e', }, # rubocop:disable Naming/VariableNumber
        ],
      )
      expect(props[:files].pluck(:byteSize)).to eq([json_file, sqlite_file].map { |f| f.file.blob.byte_size })
      expect(props).to include(canDownload: true, restriction: nil)
      expect(inertia).to have_deferred_props(:preview)
    end

    it "computes only the preview for the deferred preview's reload: no head, no computed catalog fields" do
      layout = DownloadableResource.published.where(resource_type: 'mushaf-layout')
        .where('name LIKE ?', 'KFGQPC V2 layout%').order(:id).first!
      get page_path(layout, 'page=300')
      allow(PageMeta).to receive(:new).and_call_original
      allow(Catalog::Derived).to receive(:new).and_call_original

      inertia_load_deferred_props

      expect(inertia.props.keys.map(&:to_sym)).to contain_exactly(:errors, :preview)
      expect(props[:preview][:page]).to include(number: 300)
      expect(PageMeta).not_to have_received(:new)
      expect(Catalog::Derived).not_to have_received(:new)
    end

    it 'says why a restricted resource cannot be downloaded, and lets only an admin download it' do
      restricted = create_download_resource(restricted: true)
      create_download_file(restricted)

      get page_path(restricted)
      expect(props).to include(canDownload: false)
      expect(props[:restriction]).to include('not downloaded')

      sign_in create_account
      get page_path(restricted)
      expect(props).to include(canDownload: false)

      sign_in create_account(role: :admin)
      get page_path(restricted)
      expect(props).to include(canDownload: true)
      expect(props[:restriction]).to be_present
    end

    it 'gives the copyright notice of a restricted resource as sanitized HTML' do
      restricted = create_download_resource(restricted: true)
      ResourcePermission.create!(resource_content_id: restricted.resource_content_id,
                                 copyright_notice: '<h5 style="margin:0">Notice</h5><script>x()</script>Ask first.',)

      get page_path(restricted)

      expect(props[:restriction]).to eq('<h5>Notice</h5>x()Ask first.')
    end

    it 'leaves out the copyright notice of a restricted resource that has a licence' do
      restricted = create_download_resource(restricted: true)
      ResourcePermission.create!(resource_content_id: restricted.resource_content_id, copyright_notice: 'Old notice')
      ResourceLicence.find_or_initialize_by(resource_content_id: restricted.resource_content_id)
        .update!(licence: Licence.create!(name: 'Spec licence', title: 'Spec licence'), published: true)

      get page_path(restricted)

      expect(props[:restriction]).to include('See the Licence tab for how you may use it')
      expect(props[:restriction]).not_to include('Old notice')
    end

    describe 'tabs' do
      it 'has no changelog for a resource without changelog rows, and says the licence is not yet confirmed' do
        get page_path(resource, 'tab=changelog')

        expect(props).to include(changelog: [], licence: nil, tab: 'data')
      end

      it "gives the licence's full terms, sanitized, with what the resource's own link adds" do
        licence = Licence.create!(
          name: 'Spec licence', title: 'Spec licence terms', short_name: 'Spec', url: '', summary: 'In short.',
          allowed_usage: '<ul><li onclick="x()">Reading</li></ul>', prohibited_usage: '<ul><li>Selling</li></ul>',
          terms_and_conditions: '<blockquote>As is.</blockquote><script>x()</script>',
          attribution: 'Spec publisher', copyright_holders: '<p>Spec publisher</p>', contact: 'spec@example.test',
          credits: '<p>Licence credits</p>',
        )
        ResourceLicence.find_or_initialize_by(resource_content_id: resource.resource_content_id).update!(
          licence:, credits: '<p>Resource credits</p>', notes: '<p>A note</p>', source_url: 'https://example.test/src',
          confidence: 'published', published: true,
        )

        get page_path(resource, 'tab=licence')

        expect(props[:tab]).to eq('licence')
        expect(props[:licence]).to eq(
          name: 'Spec', title: 'Spec licence terms', shortName: 'Spec', summary: 'In short.', url: nil,
          allowed: '<ul><li>Reading</li></ul>', askFirst: nil, prohibited: '<ul><li>Selling</li></ul>',
          terms: '<blockquote>As is.</blockquote>x()', notes: '<p>A note</p>',
          copyrightHolders: '<p>Spec publisher</p>', credits: ['<p>Licence credits</p>', '<p>Resource credits</p>'],
          specialThanks: [], contact: { label: 'spec@example.test', href: 'mailto:spec@example.test' },
          confidence: 'published',
        )
        expect(props[:attribution]).to eq(
          line: 'Spec publisher',
          qul: "For the full licence, see #{resource.licence_tab_url}",
        )
        expect(props[:source]).to eq(label: 'https://example.test/src', href: 'https://example.test/src')
      end

      it 'shows no licence, credit line or source until a super admin publishes the licence' do
        licence = Licence.create!(name: 'Spec licence', title: 'Spec licence', attribution: 'Licence line')
        link = ResourceLicence.find_or_initialize_by(resource_content_id: resource.resource_content_id)
        link.update!(licence:, source_url: 'https://example.test/src', published: false)

        get page_path(resource, 'tab=licence')
        expect(props).to include(licence: nil, source: nil)
        expect(props[:attribution][:line]).to eq(resource.catalog_name)

        link.update!(published: true)
        get page_path(resource, 'tab=licence')
        expect(props[:licence][:title]).to eq('Spec licence')
        expect(props[:attribution][:line]).to eq('Licence line')
      end

      it 'links the licence and source URLs only when they are web URLs' do
        licence = Licence.create!(name: 'Spec licence', title: 'Spec licence', url: 'javascript:alert(1)')
        ResourceLicence.find_or_initialize_by(resource_content_id: resource.resource_content_id)
          .update!(licence:, source_url: 'data:text/html,x', published: true)

        get page_path(resource, 'tab=licence')
        expect(props[:licence][:url]).to be_nil
        expect(props[:source]).to eq(label: 'data:text/html,x', href: nil)

        licence.update!(url: ' https://example.test/licence ')
        get page_path(resource, 'tab=licence')
        expect(props[:licence][:url]).to eq('https://example.test/licence')
      end

      it "prefers the resource's own credit line, and gives the resource name without one" do
        get page_path(resource, 'tab=licence')
        expect(props[:attribution]).to eq(
          line: resource.catalog_name, qul: "For the full licence, see #{resource.licence_tab_url}",
        )

        licence = Licence.create!(name: 'Spec licence', title: 'Spec licence', attribution: 'Licence line')
        ResourceLicence.find_or_initialize_by(resource_content_id: resource.resource_content_id)
          .update!(licence:, attribution: 'Resource line', published: true)
        get page_path(resource, 'tab=licence')
        expect(props[:attribution][:line]).to eq('Resource line')
      end

      it 'lists the published changelog entries, newest first, without their author' do
        author = create_account
        older = ChangeLog.create!(resource_content_id: resource.resource_content_id, user: author, title: 'First',
                                  text: '<p>First</p>', excerpt: 'First export', published: true,
                                  created_at: Time.zone.local(2026, 1, 2),)
        newer = ChangeLog.create!(resource_content_id: resource.resource_content_id, user: author, title: 'Fixed',
                                  text: '<p>Fixed</p>', excerpt: 'Fixed a word', published: true,
                                  created_at: Time.zone.local(2026, 3, 4),)
        ChangeLog.create!(resource_content_id: resource.resource_content_id, user: author, title: 'Draft',
                          text: 'Draft', excerpt: 'Draft', published: false,)

        get page_path(resource, 'tab=changelog')

        expect(props[:tab]).to eq('changelog')
        expect(props[:changelog]).to eq(
          [
            { id: newer.id, title: 'Fixed', excerpt: 'Fixed a word', date: '4 March 2026',
              path: "/changelog/#{newer.id}", },
            { id: older.id, title: 'First', excerpt: 'First export', date: '2 January 2026',
              path: "/changelog/#{older.id}", },
          ],
        )
      end

      it 'opens the tab the query names, and Data for the old Preview tab and an unknown tab' do
        ['data', 'docs', 'licence'].each do |tab|
          get page_path(resource, "tab=#{tab}")
          expect(props[:tab]).to eq(tab)
        end
        ['preview', 'nonsense'].each do |tab|
          get page_path(resource, "tab=#{tab}")
          expect(props[:tab]).to eq('data')
        end
      end
    end

    describe 'Data overview and Docs tab (the format doc of the type, app/views/resources/docs)' do
      # The format docs of these types (the first published resource of each) hold no code block.
      doc_without_sample = ['ayah-topics', 'ayah-theme']
      # The snapshot has no resources of these types yet: the riwayah exporter makes them.
      not_on_snapshot = ['riwayah-text', 'ayah-numbering']

      it 'gives every type its format guide for the Docs tab, and its schemas and a code sample for the overview' do
        (DownloadableResource::RESOURCE_TYPES - not_on_snapshot).each do |type|
          published = DownloadableResource.published.where(resource_type: type).order(:id).first
          expect(published).to be_present, "no published #{type} on the clone"

          get page_path(published, 'tab=docs')

          expect(props[:tab]).to eq('docs'), type
          expect(props[:formatGuide]&.pluck(:kind)).to include('html'), "#{type}: no format guide"
          expect(props[:schemas]).to be_present, "#{type}: schemas"
          expect(props[:schemas]).to all(include(name: be_present, columns: be_present))
          expect(props[:codeSample].present?).to eq(doc_without_sample.exclude?(type)), "#{type}: code sample"
          expect(props[:codeSample]).to include(kind: 'code', code: be_present) if props[:codeSample]
        end
      end

      it 'reads the schema of a table and of a column list, and gives the first code block as the sample' do
        get page_path(resource)

        columns = [
          ['ayah_key', 'the ayah this row is for.'],
          ['group_ayah_key', 'the ayah key holding the shared tafsir text.'],
          ['from_ayah / to_ayah', 'first and last ayah of the passage, for convenience.'],
          ['ayah_keys', 'comma-separated list of every ayah the passage covers.'],
          ['text', 'the tafsir. When it is blank, read the text from group_ayah_key instead.'],
        ]
        expect(props[:schemas]).to eq(
          [{ name: 'SQLite columns', columns: columns.map { |name, text| { name:, type: nil, description: text } } }],
        )
        expect(props[:codeSample]).to include(kind: 'code', label: 'JSON', code: start_with("{\n  \"2:3\": {"))
      end

      it 'has no guide, schema or code sample for a resource whose format doc is missing, and no Docs tab' do
        resource.update_columns(resource_type: 'morphology')

        get page_path(resource, 'tab=docs')

        expect(props).to include(formatGuide: nil, schemas: [], codeSample: nil, tab: 'data')
      end
    end

    describe 'the copyable download URL' do
      def download_path_from_props
        "/resources/#{props[:resource][:type]}/#{props[:resource][:toParam]}/download/#{props[:files].first[:id]}"
      end

      it 'is the download route, which sends an anonymous visitor to sign in first in sign-in mode' do
        get page_path(resource)
        path = download_path_from_props

        get path

        expect(response).to have_http_status(:found)
        expect(URI(response.location).path).to eq('/users/sign_in')
        expect(json_file.reload.anonymous_download_count.to_i).to eq(0)
      end

      it 'is the download route, which sends the file in public mode', download_mode: 'public' do
        get page_path(resource)
        path = download_path_from_props

        get path

        expect(response).to redirect_to(json_file.file.url)
        expect(json_file.reload.anonymous_download_count).to eq(1)
      end
    end

    it 'lists the font a layout requires before what it pairs with, and the layout under the font' do
      layout = resource_named('KFGQPC V2 layout (1421H print)')
      font = resource_named('QPC V2 Font')
      script = resource_named('QPC V2 Glyph - Word by Word')
      other = create_download_resource
      other.downloadable_related_resources.create!(related_resource: layout)

      get page_path(layout)

      groups = props[:worksWith]
      expect(groups.pluck(:key)).to eq(['requires', 'pairs_with'])
      expect(groups.first[:links]).to eq([{ typeLabel: 'Font',
                                            resource: { id: font.id, toParam: font.to_param,
                                                        name: 'QPC V2 Font', type: 'font', }, }])
      expect(groups.second[:links].map { |link| link[:resource][:id] }).to eq([script.id, other.id])

      get page_path(font)

      needed_by = props[:worksWith].find { |group| group[:key] == 'required_by' }
      expect(needed_by[:links].map { |link| link[:resource][:id] }).to include(layout.id, script.id)
    end

    it 'shows the computed fields of a resource, and an override in its meta data in their place' do
      layout = resource_named('KFGQPC V2 layout (1421H print)')

      get page_path(layout)

      expect(props[:resource]).to include(status: 'stable', scriptFamily: 'Madani',
                                          summary: start_with('Mushaf layout with 604 pages'),)
      expect(props[:facts]).to include({ label: 'Script family', value: 'Madani' },
                                       { label: 'Rendering', value: 'Glyph font for each page' })
      # The header has the type and the download panel the updated date.
      expect(props[:facts].pluck(:label)).not_to include('Type', 'Updated')

      override_catalog(layout, 'script-family' => 'indopak', 'rendering' => 'svg', 'status' => 'beta',
                               'display-name' => 'Madinah layout',)
      get page_path(layout)

      expect(props[:resource]).to include(name: 'Madinah layout', status: 'beta', scriptFamily: 'IndoPak')
      expect(props[:facts]).to include({ label: 'Script family', value: 'IndoPak' },
                                       { label: 'Rendering', value: 'SVG' })
    end

    describe 'recitations' do
      let(:recitations) { DownloadableResource.published.where(resource_type: 'recitation') }
      let(:fact) { ->(label) { props[:facts].find { |row| row[:label] == label }&.fetch(:value) } }

      it 'lists the ayah by ayah clips on the gapless page, and keeps the page of the clips at its own URL' do
        clips = recitations.detect(&:catalog_clips_of)
        gapless = DownloadableResource.find(clips.catalog_clips_of)

        get page_path(gapless)
        expect(props[:clips].pluck(:toParam)).to include(clips.to_param)
        expect(props[:gapless]).to be_nil
        expect(fact['Audio']).to start_with('Gapless')

        get page_path(clips)
        expect(response).to have_http_status(:ok)
        expect(props[:gapless]).to include(toParam: gapless.to_param)
        expect(props[:clips]).to eq([])
      end

      it 'says how much of the Quran has letter timings, and shows a recitation on licence hold as word timed' do
        letters = recitations.detect { |row| row.catalog_timing == 'letter' }
        get page_path(letters)
        expect(fact['Timing data']).to eq('Letter & word timings')
        expect(fact['Letter coverage']).to match(/\A[\d,]+ of 6,236 ayahs/)

        held = Audio::Recitation.where(id: Audio::LetterTimings::LICENCE_HOLD).pluck(:resource_content_id)
        held = recitations.where(resource_content_id: held).to_a
        expect(held).to be_present
        held.each do |resource|
          get page_path(resource)
          expect(fact['Timing data']).to eq('Word timings')
          expect(fact['Letter coverage']).to be_nil
        end
      end
    end

    describe 'the download sign-in returned for (?download=)' do
      it 'is started for a signed-in user' do
        sign_in create_account
        get page_path(resource, "download=#{sqlite_file.id}")

        expect(props).to include(download: sqlite_file.id, downloadMode: 'sign_in')
      end

      it 'is not started for an anonymous visitor in sign-in mode, nor for a file of another resource' do
        get page_path(resource, "download=#{sqlite_file.id}")
        expect(props[:download]).to be_nil

        sign_in create_account
        other = create_download_file(create_download_resource)
        get page_path(resource, "download=#{other.id}")
        expect(props[:download]).to be_nil
      end

      it 'is started for anyone in public mode', download_mode: 'public' do
        get page_path(resource, "download=#{json_file.id}")

        expect(props).to include(download: json_file.id, downloadMode: 'public')
      end
    end

    it 'has the head of the resource: title, description, canonical, Open Graph and Dataset JSON-LD' do
      resource.update_columns(short_summary: 'A spec tafsir in JSON and SQLite.')

      get page_path(resource, 'tab=data')

      url = "https://qul.tarteel.ai/resources/tafsir/#{resource.slug}"
      title = "#{resource.name} - Tafsir - QUL"
      expect(html.at('title').text).to eq(title)
      expect(html.at('meta[name="description"]')['content']).to eq('A spec tafsir in JSON and SQLite.')
      expect(html.at('link[rel="canonical"]')['href']).to eq(url)
      expect(html.at('meta[property="og:title"]')['content']).to eq(title)
      expect(html.at('meta[property="og:url"]')['content']).to eq(url)
      json_ld = JSON.parse(html.at('script[type="application/ld+json"]').text)
      expect(json_ld).to include('@type' => 'Dataset', 'name' => title, 'url' => url,
                                 'description' => 'A spec tafsir in JSON and SQLite.',)
      expect(json_ld['distribution']).to eq(
        [{ '@type' => 'DataDownload', 'name' => 'json', 'encodingFormat' => 'JSON', 'contentSize' => 1 },
         { '@type' => 'DataDownload', 'name' => 'simple.sqlite', 'encodingFormat' => 'SQLite',
           'contentSize' => 5_242_880, },],
      )
    end

    # Every key of the page's own props, at any depth. A key outside this list fails the spec, so
    # a new prop is a decision: no data source, changelog author, download count or user field.
    allowed_keys = [
      :resource, :type, :statuses, :files, :facts, :worksWith, :changelog, :licence, :tab, :downloadMode, :download,
      :attribution, :source, :line, :qul, :shortName, :allowed, :askFirst, :prohibited, :terms, :notes,
      :copyrightHolders, :credits, :specialThanks, :contact, :confidence, :href, :issueUrl, :canDownload, :restriction,
      :release,
      :version, :updatedOn, :guidePath, :formatGuide,
      :schemas, :codeSample, :kind, :html, :language, :code, :columns, :id, :name, :toParam, :status, :scriptFamily,
      :language, :granularity, :summary, :info, :supersededBy, :rendering,
      :key, :label, :title, :description, :category, :filename, :format, :formatLabel, :byteSize,
      :md5, # rubocop:disable Naming/VariableNumber -- the serialized prop name
      :clips, :gapless, :value, :links, :typeLabel, :url, :excerpt, :date, :path,
    ]
    shared_keys = [:auth, :nav, :errors, :flash, :head]

    def keys_of(value)
      case value
      when Hash then value.keys + value.values.flat_map { |v| keys_of(v) }
      when Array then value.flat_map { |v| keys_of(v) }
      else []
      end
    end

    it 'sends only allowed keys, with no data source, changelog author or user field' do
      author = create_account.tap { |user| user.update_columns(first_name: 'Changelog', last_name: 'Authorname') }
      ChangeLog.create!(resource_content_id: resource.resource_content_id, user: author, title: 'Fixed',
                        text: 'Fixed', excerpt: 'Fixed', published: true,)
      resource.downloadable_related_resources.create!(related_resource: create_download_resource)
      sign_in create_account(role: :admin)

      get page_path(resource)

      own = props.except(*shared_keys)
      expect(keys_of(own).uniq - allowed_keys).to eq([])
      expect(own.to_json).not_to include(author.email, 'Authorname')
      expect(props.keys - own.keys).to match_array(shared_keys & props.keys)
    end

    it 'names the resource in the content issue form' do
      get page_path(resource)

      query = Rack::Utils.parse_query(URI(props[:issueUrl]).query)
      expect(props[:issueUrl]).to start_with('https://github.com/TarteelAI/quranic-universal-library/issues/new?')
      expect(query).to eq('template' => 'content_issue.yml', 'resource_type' => 'Tafsir',
                          'resource_name' => resource.name,
                          'resource_link' => "https://qul.tarteel.ai/resources/tafsir/#{resource.slug}",)
    end

    it 'gives every resource type an option of the issue form dropdown' do
      form = YAML.load_file(Rails.root.join('.github', 'ISSUE_TEMPLATE', 'content_issue.yml'))
      options = form['body'].find { |field| field['id'] == 'resource_type' }.dig('attributes', 'options')

      expect(Catalog::Taxonomy::ISSUE_TYPES.keys).to match_array(DownloadableResource::RESOURCE_TYPES)
      expect(options).to include(*Catalog::Taxonomy::ISSUE_TYPES.values)
    end
  end
end
