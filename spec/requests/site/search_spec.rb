# frozen_string_literal: true

require 'clone_helper'

# The Quran text search (/search, Site::SearchController).
RSpec.describe 'Quran search (/search)', type: :request do
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }

  before { host! 'localhost' }

  it 'renders the empty search on the server, indexed, with the scripts and the default font' do
    SsrServer.with_ssr { get '/search' }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('site/SearchPage')
    expect(inertia.props).to include(query: '', results: nil, script: 'text_qpc_hafs', minQueryLength: 2)
    expect(inertia.props[:scripts].pluck(:value)).to eq(Search::DisplayScripts::ALL.map(&:column))
    expect(inertia.props[:font][:family]).to eq('qpc-hafs')
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Search the Quran')
    expect(page.at('head meta[name="robots"]')['content']).to eq('index, follow')
  end

  it 'finds the ayah of a key, with its text in the chosen script' do
    get '/search', params: { q: '1:1', script: 'text_uthmani' }, headers: inertia_headers

    results = inertia.props[:results]
    expect(results).to include(count: 1, page: 1, pages: 1)
    ayah = results[:ayahs].first
    expect(ayah[:key]).to eq('1:1')
    expect(ayah[:segments].pluck(:text).join).to eq(Verse.find_by(verse_key: '1:1').text_uthmani)
    expect(inertia.props[:font][:family]).to eq('me_quran')
  end

  it 'marks the match in each ayah, names the scripts it was found in, and is not indexed' do
    get '/search', params: { q: 'الرحمن الرحيم' }, headers: inertia_headers

    results = inertia.props[:results]
    expect(results[:count]).to be > 1
    first = results[:ayahs].first
    expect(first[:key]).to eq('1:1')
    expect(first[:segments].any? { |segment| segment[:match] }).to be(true)
    expect(first[:matchedIn]).to include('QPC Hafs')
    get '/search', params: { q: 'الرحمن الرحيم' }
    expect(response.parsed_body.at('head meta[name="robots"]')['content']).to eq('noindex, follow')
  end

  it 'pages 20 ayahs at a time and answers 404 past the last page' do
    get '/search', params: { q: 'الله' }, headers: inertia_headers
    results = inertia.props[:results]
    expect(results[:ayahs].size).to eq(Search::ResultsPage::PER_PAGE)
    expect(results[:pages]).to eq((results[:count] / 20.0).ceil)

    get '/search', params: { q: 'الله', page: results[:pages] + 1 }
    expect(response).to have_http_status(:not_found)
  end

  it 'searches nothing for a query that is too short, and falls back to the default script' do
    get '/search', params: { q: 'ا', script: 'nope' }, headers: inertia_headers

    expect(inertia.props).to include(query: 'ا', results: nil, script: 'text_qpc_hafs')
  end
end
