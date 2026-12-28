# frozen_string_literal: true

require 'clone_helper'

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
  it 'answers a word gap with a huge or inverted bound instead of failing' do
    get '/search', params: { q: 'الله {1000} الله' }, headers: inertia_headers
    expect(response).to have_http_status(:ok)
    expect(inertia.props[:results][:count]).to eq(0)

    get '/search', params: { q: 'من {5,2} الله' }, headers: inertia_headers
    expect(response).to have_http_status(:ok)
    expect(inertia.props[:results][:count]).to be > 0
  end

  it 'shows nothing found for a pattern the database rejects' do
    error = ActiveRecord::StatementInvalid.new('invalid regular expression')
    allow(error).to receive(:cause).and_return(PG::InvalidRegularExpression.new)
    allow_any_instance_of(Search::QuranText).to receive(:relation).and_raise(error)

    get '/search', params: { q: 'من {2} الله' }, headers: inertia_headers

    expect(response).to have_http_status(:ok)
    expect(inertia.props[:results]).to include(count: 0, ayahs: [])
  end

  it 'cuts a very long query' do
    get '/search', params: { q: 'ب' * 5000 }, headers: inertia_headers

    expect(inertia.props[:query].length).to eq(Search::QuranText::MAX_QUERY_LENGTH)
    expect(inertia.props[:results][:count]).to eq(0)
  end

  it 'reads only the columns it shows and skips the page query when nothing matched' do
    queries = []
    callback = ->(*, payload) { queries << payload[:sql] if payload[:sql].include?('"verses"') }

    ActiveSupport::Notifications.subscribed(callback, 'sql.active_record') do
      get '/search', params: { q: 'الرحمن الرحيم' }, headers: inertia_headers
    end
    page_query = queries.find { |sql| sql.include?('LIMIT') }
    expect(page_query).not_to include('"verses".*')
    expect(page_query).not_to include('text_qpc_hafs_tajweed')

    queries.clear
    ActiveSupport::Notifications.subscribed(callback, 'sql.active_record') do
      get '/search', params: { q: 'xyzxyz' }, headers: inertia_headers
    end
    expect(inertia.props[:results]).to include(count: 0, ayahs: [])
    expect(queries.size).to eq(1)
  end
end
