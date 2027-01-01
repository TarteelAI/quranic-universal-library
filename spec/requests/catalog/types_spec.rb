# frozen_string_literal: true

require 'clone_helper'

require_relative '../../support/catalog_resources'

RSpec.describe 'Type pages (/resources/:type)', type: :request do
  let(:types) { DownloadableResource::RESOURCE_TYPES }

  # SQL statements a block sends to either database, without schema and transaction queries.
  def count_queries(&)
    count = 0
    counter = lambda do |*, payload|
      count += 1 unless payload[:cached] || ['SCHEMA', 'TRANSACTION'].include?(payload[:name])
    end
    ActiveSupport::Notifications.subscribed(counter, 'sql.active_record', &)
    count
  end

  describe 'the new pages' do
    it 'renders the Inertia page for each of the 16 types, with each published resource on a card' do
      expect(types.size).to eq(16)

      types.each do |type|
        get "/resources/#{type}"

        expect(response).to have_http_status(:ok)
        expect(controller).to be_a(Catalog::TypesController)
        expect(inertia).to render_component('catalog/TypePage')
        expect(inertia.props[:type]).to include(key: type)
        published = listed_resources.where(resource_type: type)
        expect(inertia.props[:total]).to eq(published.count)
        if published.count > Catalog::TypesController::SEARCH_ABOVE
          expect(inertia.props[:cards].size).to eq(Catalog::TypesController::PER_PAGE), type
          expect(published.ids).to include(*inertia.props[:resources].pluck(:id)), type
        else
          expect(inertia.props[:resources].pluck(:id)).to match_array(published.ids), type
        end
        expect(inertia.props[:resources].pluck(:name)).to all(be_present)
        expect(inertia.props[:cards].pluck(:ids).flatten).to eq(inertia.props[:resources].pluck(:id)), type
      end
    end

    it 'gives each of the 16 types its own title, description and JSON-LD' do
      heads = types.map do |type|
        get "/resources/#{type}"

        html = response.parsed_body
        taxonomy = Catalog::Taxonomy.type(type)
        title = html.at('title').text
        description = html.at('meta[name="description"]')['content']
        json_ld = JSON.parse(html.at('script[type="application/ld+json"]').text)
        expect(title).to eq("#{taxonomy.title} - QUL")
        expect(description).to eq(taxonomy.description)
        expect(json_ld).to include('@type' => 'CollectionPage', 'name' => title,
                                   'url' => "https://qul.tarteel.ai/resources/#{type}",)
        [title, description, json_ld]
      end

      expect(heads.map(&:first).uniq.size).to eq(16)
      expect(heads.map(&:second).uniq.size).to eq(16)
      expect(heads.map(&:third).uniq.size).to eq(16)
    end

    it 'shows no "Which one should I pick?" block for a type with no status data beyond the default' do
      resources = DownloadableResource.published.where(resource_type: 'translation')
      expect(resources.reject(&:stable?)).to be_empty

      get '/resources/translation'

      expect(inertia.props[:pick]).to be_nil
      expect(inertia.props[:comparison]).to be_nil
    end

    it 'shows the block on a type where one resource is older, and a superseded card links to its replacement' do
      old = resource_named('Syllables Transliteration(Old)')
      replacement = resource_named('Syllables Transliteration')

      get '/resources/transliteration'

      expect(inertia.props[:pick]).to eq(Catalog::Taxonomy::PICK_DEFAULT)
      card = inertia.props[:resources].find { |c| c[:id] == old.id }
      expect(card).to include(status: 'superseded', supersededBy: include(id: replacement.id,
                                                                          toParam: replacement.to_param,),)
      expect(inertia.props[:statuses].pluck(:key)).to eq(['stable', 'beta', 'legacy', 'superseded'])
    end

    it 'runs the same number of queries whatever the number of resources on the page' do
      get '/resources/font' # loads the code and the schema
      fonts = DownloadableResource.published.where(resource_type: 'font')
      # Both counts compute the catalog fields: the write below makes the second one compute them.
      Catalog::Derived.latest = nil
      all = count_queries { get '/resources/font' }
      expect(inertia.props[:resources].size).to be > 20
      expect(inertia.props[:comparison][:rows].size).to eq(inertia.props[:resources].size)

      fonts.where.not(id: fonts.order(:id).limit(2)).update_all(published: false)
      few = count_queries { get '/resources/font' }

      # A query per resource would add more than 20 here; a preload with nothing to load is skipped.
      expect(inertia.props[:resources].size).to eq(2)
      expect(all).to be_between(few, few + 2)
      # With the catalog fields computed anew, five of them for the recitations (Catalog::Recitations).
      expect(all).to be <= 25
    end

    it "compares every published layout with its mushaf's page count and lines per page" do
      get '/resources/mushaf-layout'

      comparison = inertia.props[:comparison]
      expect(comparison[:columns].pluck(:key)).to eq(['script_family', 'pages', 'lines_per_page', 'rendering', 'font',
                                                      'status',])
      layouts = DownloadableResource.published.where(resource_type: 'mushaf-layout')
      expect(comparison[:rows].pluck(:id)).to match_array(layouts.ids)

      # The mushaf of each layout, straight from the content database: the `mushaf` meta key, else
      # the enabled mushaf with the lowest id on the layout's content row.
      expected = layouts.to_h do |layout|
        mushaf_id = QulQuranRecord.connection.select_value(<<~SQL.squish)
          SELECT m.id FROM resource_contents rc
          JOIN mushafs m ON m.id::text = NULLIF(rc.meta_data->>'mushaf', '')
             OR (NULLIF(rc.meta_data->>'mushaf', '') IS NULL AND m.resource_content_id = rc.id)
          WHERE rc.id = #{layout.resource_content_id.to_i}
          ORDER BY m.enabled DESC, m.id ASC LIMIT 1
        SQL
        mushaf = QulQuranRecord.connection.select_one(
          "SELECT pages_count, lines_per_page FROM mushafs WHERE id = #{mushaf_id.to_i}",
        )
        [layout.id, { 'pages' => mushaf&.fetch('pages_count'), 'linesPerPage' => mushaf&.fetch('lines_per_page') }]
      end
      expect(comparison[:rows].to_h { |row| [row[:id], row.slice(:pages, :linesPerPage)] }).to eq(expected)
      expect(expected.values.pluck('pages')).to all(be_positive)

      # One layout's mushaf has more page rows than pages; the table shows the page count.
      page_rows = MushafPage.group(:mushaf_id).count
      over = layouts.select do |layout|
        mushaf = MushafLayouts::Page.mushaf_for(layout)
        mushaf && page_rows.fetch(mushaf.id, 0) > mushaf.pages_count
      end
      expect(over).not_to be_empty
      over.each do |layout|
        row = comparison[:rows].find { |r| r[:id] == layout.id }
        expect(row[:pages]).to eq(MushafLayouts::Page.mushaf_for(layout).pages_count)
      end
    end

    it 'names the font a layout requires, when that font is published' do
      layout = resource_named('KFGQPC V2 layout (1421H print)')
      font = resource_named('QPC V2 Font')

      get '/resources/mushaf-layout'

      row = inertia.props[:comparison][:rows].find { |r| r[:id] == layout.id }
      expect(row).to include(font: include(id: font.id, name: 'QPC V2 Font'), scriptFamily: 'Madani',
                             rendering: 'Glyph font for each page', status: 'stable',)

      font.update_columns(published: false)
      get '/resources/mushaf-layout'

      expect(inertia.props[:comparison][:rows].find { |r| r[:id] == layout.id }[:font]).to be_nil
    end

    it 'has a comparison table for scripts and fonts too, without layout facts' do
      ['quran-script', 'font'].each do |type|
        get "/resources/#{type}"

        rows = inertia.props[:comparison][:rows]
        expect(rows.pluck(:id)).to match_array(DownloadableResource.published.where(resource_type: type).ids)
        expect(rows.pluck(:pages, :linesPerPage).flatten).to all(be_nil)
      end
    end

    it "links each type to its format guide, the same page the detail page's Data tab links to" do
      get '/resources/mushaf-layout'
      expect(inertia.props[:guidePath]).to eq('/docs/resource-mushaf-layouts')

      types.each do |type|
        get "/resources/#{type}"
        guide = Catalog::Taxonomy::GUIDES[type]
        expect(inertia.props[:guidePath]).to eq(guide && "/docs/#{guide}"), type
      end
    end

    it 'sends no guide for a type without one' do
      stub_const('Catalog::Taxonomy::GUIDES', Catalog::Taxonomy::GUIDES.except('ayah-theme'))
      get '/resources/ayah-theme'

      expect(inertia.props[:guidePath]).to be_nil
    end

    it 'sends the taxonomy as props: every type, with its category' do
      get '/resources/translation'

      expect(inertia.props[:types].pluck(:key)).to eq(Catalog::Taxonomy.types.map(&:key))
      expect(inertia.props[:type]).to include(
        title: 'Translations',
        category: { key: 'translation', label: 'Translation' },
      )
    end

    it 'gives each card its detail path, language, granularity, summary and formats' do
      resource = DownloadableResource.published.where(resource_type: 'translation').where.not(language_id: nil).first
      get '/resources/translation', params: { q: resource.catalog_name }

      card = inertia.props[:resources].find { |c| c[:id] == resource.id }
      expect(card).to include(
        name: resource.catalog_name,
        type: 'translation',
        toParam: resource.to_param,
        language: resource.language.name,
        granularity: resource.humanize_cardinality_type,
        summary: resource.summary,
        formats: Catalog::Taxonomy.formats_of(resource.downloadable_files.where(published: true).pluck(:file_type)),
      )
    end

    it 'takes the language from the content row when the resource row has none' do
      resource = DownloadableResource.published.where(resource_type: 'translation', language_id: nil)
        .find { |r| r.resource_content&.language }
      skip 'every published translation has a language on its resource row' unless resource

      get '/resources/translation', params: { q: resource.catalog_name }

      card = inertia.props[:resources].find { |c| c[:id] == resource.id }
      expect(card[:language]).to eq(resource.resource_content.language.name)
    end

    it 'returns 404 with the Inertia error page in the new layout for an unknown type' do
      get '/resources/no-such-type'

      expect(response).to have_http_status(:not_found)
      expect(inertia).to render_component('errors/ErrorPage')
      expect(inertia).to have_props(status: 404)
      html = response.parsed_body
      expect(html.at('meta[name="turbo-visit-control"]')['content']).to eq('reload')
      expect(html.at('meta[name="robots"]')['content']).to eq('noindex')
      expect(html.at('title').text).to eq('Page not found - QUL')
    end

    it 'returns 404 for a format variant of a type page' do
      get '/resources/translation.json'

      expect(response).to have_http_status(:not_found)
    end

    it 'puts the head on the page: title, description, canonical, Open Graph, Twitter, JSON-LD' do
      get '/resources/mushaf-layout'

      html = response.parsed_body
      type = Catalog::Taxonomy.type('mushaf-layout')
      expect(html.at('title').text).to eq('Mushaf layouts - QUL')
      expect(html.at('meta[name="description"]')['content']).to eq(type.description)
      expect(html.at('link[rel="canonical"]')['href']).to eq('https://qul.tarteel.ai/resources/mushaf-layout')
      expect(html.at('meta[property="og:title"]')['content']).to eq('Mushaf layouts - QUL')
      expect(html.at('meta[property="og:url"]')['content']).to eq('https://qul.tarteel.ai/resources/mushaf-layout')
      expect(html.at('meta[property="og:image"]')['content']).to be_present
      expect(html.at('meta[name="twitter:card"]')['content']).to eq('summary_large_image')
      expect(html.at('meta[name="twitter:title"]')['content']).to eq('Mushaf layouts - QUL')
      json_ld = JSON.parse(html.at('script[type="application/ld+json"]').text)
      expect(json_ld).to include(
        '@type' => 'CollectionPage',
        'url' => 'https://qul.tarteel.ai/resources/mushaf-layout',
        'name' => 'Mushaf layouts - QUL',
      )
    end

    it 'loads GA4 without its own page view, and the Sentry loader' do
      get '/resources/font'

      html = response.parsed_body
      expect(html.css('script[src]').pluck('src')).to include(
        'https://www.googletagmanager.com/gtag/js?id=G-57749XV2P9',
        a_string_starting_with('https://js.sentry-cdn.com/'),
      )
      expect(response.body).to include("gtag('config', 'G-57749XV2P9', { send_page_view: false })")
    end

    it 'server-renders the type name and the resource names into the first response' do
      SsrServer.with_ssr { get '/resources/tafsir' }

      expect(response).to have_http_status(:ok)
      app = response.parsed_body.at('#app[data-server-rendered="true"]')
      expect(app).to be_present
      expect(app.at('h1').text).to start_with('Tafsirs')
      card_names = app.css('article h3').map(&:text)
      expect(card_names).to eq(inertia.props[:cards].pluck(:title))
      expect(card_names.size).to eq(Catalog::TypesController::PER_PAGE)
      expect(app.at('input[type="search"]')).to be_present
      expect(app.at('nav[aria-label="Pages"]')).to be_present

      head = response.parsed_body.at('head')
      expect(head.at('title').text).to eq('Tafsirs - QUL')
      expect(head.at('link[rel="canonical"]')['href']).to eq('https://qul.tarteel.ai/resources/tafsir')
      expect(JSON.parse(head.at('script[type="application/ld+json"]').text)).to include('@type' => 'CollectionPage')
    end
  end

  describe 'search, filters, sort and pages on a searched type' do
    let(:translations) { DownloadableResource.published.where(resource_type: 'translation').to_a }
    let(:per_page) { Catalog::TypesController::PER_PAGE }

    def language_of(resource)
      resource.language || resource.resource_content&.language
    end

    it 'sends the first page of cards, the total and the search state' do
      get '/resources/translation'

      expect(inertia.props[:total]).to eq(translations.size)
      expect(inertia.props[:cards].size).to eq(per_page)
      expect(inertia.props[:search]).to include(q: '', sort: 'popular', page: 1, matches: translations.size)
      # The pages count cards, which hold every translation of a language.
      cards = translations.map { |resource| resource.catalog_group&.key || resource.id }.uniq
      expect(inertia.props[:search][:pages]).to eq((cards.size / per_page.to_f).ceil)
      expect(inertia.props[:search][:filters].pluck(:key)).to eq(['language', 'granularity'])
    end

    it 'never shows a resource twice across the pages, and shows each one' do
      get '/resources/translation'
      pages = inertia.props[:search][:pages]

      ids = (1..pages).flat_map do |page|
        get '/resources/translation', params: { page: page }
        expect(inertia.props[:search][:page]).to eq(page)
        inertia.props[:resources].pluck(:id)
      end
      expect(ids.size).to eq(ids.uniq.size)
      expect(ids).to match_array(translations.map(&:id))
    end

    it 'narrows the list by a language name' do
      get '/resources/translation', params: { q: 'urdu' }

      urdu = translations.select { |resource| language_of(resource)&.name == 'Urdu' }
      expect(urdu.size).to be > 1
      expect(inertia.props[:search]).to include(q: 'urdu', matches: urdu.size)
      expect(inertia.props[:resources].pluck(:id)).to match_array(urdu.map(&:id))
      expect(inertia.props[:resources].pluck(:language)).to all(eq('Urdu'))
    end

    it 'narrows the list by a resource name' do
      resource = translations.max_by { |r| r.catalog_name.length }
      get '/resources/translation', params: { q: resource.catalog_name }

      expect(inertia.props[:resources].pluck(:id)).to include(resource.id)
      expect(inertia.props[:search][:matches]).to be < translations.size
    end

    it 'lists only the languages that have a translation, and filters by one' do
      get '/resources/translation'

      languages = translations.filter_map { |resource| language_of(resource) }
      offered = inertia.props[:search][:filters].find { |filter| filter[:key] == 'language' }[:options]
      expect(offered.pluck(:key)).to match_array(languages.map(&:iso_code).uniq)
      expect(offered.find { |language| language[:key] == 'ur' }).to include(
        name: 'Urdu', count: languages.count { |language| language.iso_code == 'ur' },
      )

      get '/resources/translation', params: { language: 'ur' }

      expect(inertia.props[:search][:filters].first).to include(key: 'language', values: ['ur'])
      expect(inertia.props[:resources].pluck(:language)).to all(eq('Urdu'))
      expect(inertia.props[:search][:matches]).to eq(languages.count { |language| language.iso_code == 'ur' })

      # Two languages: a URL takes any number of values.
      get '/resources/translation', params: { language: ['ur', 'en'] }

      expect(inertia.props[:search][:filters].first[:values]).to contain_exactly('ur', 'en')
      expect(inertia.props[:search][:matches]).to eq(languages.map(&:iso_code).tally.values_at('ur', 'en').sum)
      expect(inertia.props[:cards].pluck(:title)).to contain_exactly('Urdu', 'English')

      # A search offers only the languages it found.
      get '/resources/translation', params: { q: 'urdu' }

      expect(inertia.props[:search][:filters].first[:options].size).to be < offered.size
    end

    it 'takes only the query, the sort, the filters of the type and the page from the query string' do
      get '/resources/translation', params: { type: 'tafsir', format: 'docx', script: 'madani' }

      expect(inertia.props[:search][:matches]).to eq(translations.size)

      get '/resources/translation', params: { sort: 'updated' }

      expect(inertia.props[:search][:sort]).to eq('updated')
    end

    it 'filters recitations by timing, not by language or by how their files are cut' do
      recitations = DownloadableResource.published.where(resource_type: 'recitation').reject(&:catalog_clips_of)

      get '/resources/recitation', params: { granularity: '1_ayah', language: 'ar' }

      expect(inertia.props[:search][:filters].pluck(:key)).to eq(['timing', 'style', 'riwayah'])
      expect(inertia.props[:search][:filters].first[:options].pluck(:name))
        .to eq(['Letter & word timings', 'Word timings', 'Ayah timings', 'No timing'])
      expect(inertia.props[:search][:matches]).to eq(recitations.size)
      expect(inertia.props[:total]).to eq(recitations.size)

      get '/resources/recitation', params: { timing: 'word' }

      expect(inertia.props[:resources].pluck(:timing)).to all(eq('word'))
      expect(inertia.props[:search][:matches]).to eq(recitations.count { |entry| entry.catalog_timing == 'word' })
    end

    it 'opens the recitations with the finest timing first, each recording once' do
      get '/resources/recitation'

      expect(inertia.props[:sorts].pluck(:key)).to eq(['timing', 'popular', 'name', 'updated'])
      expect(inertia.props[:search][:sort]).to eq('timing')
      resources = inertia.props[:resources].index_by { |resource| resource[:id] }
      first = inertia.props[:cards].map { |card| resources.fetch(card[:ids].first)[:timing] }
      expect(first.first).to eq('letter')
      expect(first).to eq(first.sort_by { |timing| Catalog::Taxonomy.timings.index { |option| option.key == timing } })

      get '/resources/translation'
      expect(inertia.props[:sorts].first[:key]).to eq('popular')
    end

    it 'searches a smaller type with filters that fit it, on one page' do
      fonts = DownloadableResource.published.where(resource_type: 'font').to_a
      expect(fonts.size).to be <= Catalog::TypesController::SEARCH_ABOVE

      get '/resources/font'

      expect(inertia.props[:search]).to include(page: 1, pages: 1, matches: fonts.size)
      expect(inertia.props[:search][:filters].pluck(:key)).to eq(['use', 'script', 'format'])
      expect(inertia.props[:resources].pluck(:id)).to match_array(fonts.map(&:id))
      # The fonts come in runs, one for each use.
      headings = inertia.props[:cards].pluck(:heading)
      expect(headings.chunk_while(&:eql?).map(&:first)).to eq(headings.uniq)
      expect(headings).to all(be_in(Catalog::Taxonomy.font_uses.map(&:label)))

      get '/resources/font', params: { script: 'madani' }

      expect(inertia.props[:resources].pluck(:id))
        .to match_array(fonts.select { |font| font.script_family == 'madani' }.map(&:id))
    end

    it 'sends no search state and every card for a type with few resources and no filter for it' do
      published = DownloadableResource.published.where(resource_type: 'quran-metadata')
      expect(published.count).to be <= Catalog::TypesController::SEARCH_ABOVE

      get '/resources/quran-metadata', params: { q: 'zzzz', page: 2 }

      expect(inertia.props[:search]).to be_nil
      expect(inertia.props[:total]).to eq(published.count)
      expect(inertia.props[:resources].pluck(:id)).to match_array(published.ids)
    end

    it 'reads a phrase of the query as a filter of the type' do
      get '/resources/recitation', params: { q: 'husary word timing' }

      expect(inertia.props[:search][:phrases]).to eq([{ 'label' => 'Word timings', 'rest' => 'husary' }])
      expect(inertia.props[:resources]).to be_present.and(all(include(timing: 'word').or(include(timing: 'letter'))))
    end

    it 'groups tafsirs by language in the list, and keeps older versions after the others' do
      get '/resources/tafsir', params: { view: 'list', language: 'ur' }

      expect(inertia.props[:view]).to eq('list')
      expect(inertia.props[:cards].sole).to include(key: 'language:ur', title: 'Urdu')

      get '/resources/transliteration', params: { sort: 'name' }

      older = inertia.props[:resources].pluck(:status).map { |status| status.in?(['legacy', 'superseded']) ? 1 : 0 }
      expect(older).to eq(older.sort).and include(1)
    end

    it 'counts the query in every tab, whatever the filters' do
      get '/resources/translation', params: { q: 'urdu', language: 'en' }

      counts = inertia.props[:sections].to_h { |section| [section[:key], section[:count]] }
      get '/resources', params: { q: 'urdu' }

      expect(inertia.props[:total]).to eq(counts.values.sum)
      expect(inertia.props[:facets][:type]).to include({ value: 'translation', count: counts['translation'] })
    end
  end
end
