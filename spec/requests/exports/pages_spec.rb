# frozen_string_literal: true

require 'clone_helper'

RSpec.describe 'Export pages (/exports/*)', type: :request do
  let(:html) { { 'Accept' => 'text/html' } }
  let(:mushaf) { Mushaf.find(2) }
  # Approved, but drawn from a font QUL does not serve.
  let(:undrawable) { Mushaf.approved.find_by!(name: 'Sign Language') }

  before { host! 'localhost' }

  it 'lists the export pages at /exports in the site layout, as a contribution tool' do
    SsrServer.with_ssr { get '/exports', headers: html }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('exports/ExportsIndexPage')
    expect(inertia.props[:wordScripts].pluck(:value)).to include('code_v1')
    expect(inertia.props[:wordScripts].pluck(:value)).not_to include('image')
    expect(inertia.props[:ayahScripts].pluck(:value)).to include('image')
    expect(inertia.props[:mushafs]).to include(id: mushaf.id, name: mushaf.name, pagesCount: mushaf.pages_count)
    expect(inertia.props[:outlineFonts]).to eq(['qpc-dotted', 'qpc-outline'])
    expect(inertia.props[:perPageMax]).to eq(50)
    expect(inertia.props[:mushafs].pluck(:id)).not_to include(undrawable.id)
    page = response.parsed_body
    expect(page.css('form[method="get"]').pluck('action')).to eq(
      ['/exports/word', '/exports/ayah', '/exports/mushaf_page', '/exports/mushaf'],
    )
    expect(response.body).to include('qul-theme')
    expect(page.at('head title').text).to eq('Export images - QUL')
  end

  it 'serves the image tool at /exports/images in the site layout, with the word counts of each surah' do
    SsrServer.with_ssr { get '/exports/images', params: { kind: 'mushaf_page' }, headers: html }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('exports/ImageExportPage')
    expect(inertia.props[:kind]).to eq('mushaf_page')
    expect(inertia.props[:surahs].size).to eq(114)
    expect(inertia.props[:surahs].first).to eq('id' => 1, 'name' => 'Al-Fatihah', 'words' => [4, 4, 2, 3, 4, 3, 9])
    expect(inertia.props[:surahs].sum { |surah| surah['words'].size }).to eq(6236)
    expect(inertia.props[:mushafs]).to include(id: mushaf.id, name: mushaf.name, pagesCount: mushaf.pages_count)
    expect(inertia.props[:ayahScripts].pluck(:value)).to include('code_v4')
    expect(inertia.props[:mushafs].pluck(:id)).not_to include(undrawable.id)
    page = response.parsed_body
    expect(page.at('head title').text).to eq('Save Quran images - QUL')
    expect(response.body).to include('qul-theme')
    expect(page.at('a[href="/exports"]')).to be_present
  end

  it 'starts the image tool on an ayah for an unknown kind' do
    get '/exports/images', params: { kind: 'surah' }, headers: html
    expect(inertia.props[:kind]).to eq('ayah')
  end

  it 'is listed among the contribution tools' do
    get '/tools', headers: html
    tools = inertia.props[:groups].flat_map { |group| group[:tools] }
    expect(tools).to include(include(label: 'Export images', href: '/exports', icon: 'image-down'))
  end

  it 'draws a word in a page font, with its file name, and no theme or analytics' do
    SsrServer.with_ssr do
      get '/exports/word', params: { word: '1:1:2', script: 'code_v2', font_size: '400' }, headers: html
    end

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('exports/WordExportPage')
    expect(inertia.props).to include(location: '1:1:2', previousKey: '1:1:1', nextKey: '1:1:3', script: 'code_v2',
                                     fileName: 'word/code_v2/1/1/2', fontSize: 200,)
    expect(inertia.props[:text]).to include(rendering: 'glyph')
    expect(inertia.props[:text][:fonts].first[:family]).to start_with('v2-p')
    page = response.parsed_body
    expect(page.at('#content')['data-file-name']).to eq('word/code_v2/1/1/2')
    expect(page.at('head meta[name="robots"]')['content']).to eq('noindex')
    expect(response.body).not_to include('googletagmanager', 'qul-theme')
  end

  it 'finds a word by its index and falls back to QPC V1 for a script a word does not have' do
    get '/exports/word', params: { word: '1', script: 'image' }, headers: html
    expect(inertia.props).to include(location: '1:1:1', script: 'code_v1', fileName: 'word/code_v1/1/1/1')
  end

  it 'draws an ayah in a text script' do
    get '/exports/ayah', params: { ayah: '2:255', script: 'text_qpc_hafs' }, headers: html

    expect(inertia).to render_component('exports/AyahExportPage')
    verse = Verse.find_by!(verse_key: '2:255')
    expect(inertia.props).to include(verseKey: '2:255', fileName: 'ayah/text_qpc_hafs/2/255', fontSize: 36)
    expect(inertia.props[:text]).to include(rendering: 'text', text: verse.text_qpc_hafs)
  end

  it 'draws in the colour, width and padding asked for, and ignores a colour it cannot read' do
    SsrServer.with_ssr do
      get '/exports/ayah', params: { ayah: '1:2', color: '1E3A8A', max_width: '9000', padding: '24' }, headers: html
    end

    expect(inertia.props).to include(color: '#1e3a8a', maxWidth: 4000, padding: 24)
    style = response.parsed_body.at('#content')['style']
    expect(style).to include('color:#1e3a8a', 'max-width:4000px', 'padding:24px')

    get '/exports/word', params: { word: '1:1:1', color: 'red;background:url(x)' }, headers: html
    expect(inertia.props).to include(color: nil, maxWidth: 800, padding: 0)
    get '/exports/mushaf_page', params: { mushaf_id: mushaf.id, color: '#abc', padding: '-5' }, headers: html
    expect(inertia.props).to include(color: '#abc', padding: 0)
  end

  it 'answers 404 for an unknown word or ayah' do
    get '/exports/word', params: { word: '200:1:1' }, headers: html
    expect(response).to have_http_status(:not_found)
    get '/exports/ayah', params: { ayah: '115:1' }, headers: html
    expect(response).to have_http_status(:not_found)
  end

  it 'draws a mushaf page with the classes and data attributes the scripts read' do
    SsrServer.with_ssr do
      get '/exports/mushaf_page', params: { mushaf_id: mushaf.id, page_number: 2, css_class: 'tracing-mushaf x"y' },
                                  headers: html
    end

    expect(inertia).to render_component('exports/MushafPageExportPage')
    expect(inertia.props).to include(fileName: "mushaf/#{mushaf.id}/2", pageNumber: 2, cssClass: 'tracing-mushaf')
    expect(inertia.props[:pages]).to include(rendering: 'font')
    page = response.parsed_body
    expect(page.at('#content')['data-file-name']).to eq("mushaf/#{mushaf.id}/2")
    expect(page.at('#content')['class']).to include('tracing-mushaf')
    expect(page.at('#content .page#page-2')).to be_present
    word_lines = MushafWord.where(mushaf_id: mushaf.id, page_number: 2).distinct.pluck(:line_number)
    aligned = MushafLineAlignment.where(mushaf_id: mushaf.id, page_number: 2).pluck(:line_number)
    expect(page.css('.line-container[data-line]').map { |line| line['data-line'].to_i })
      .to eq((word_lines | aligned).sort)
    expect(page.at('.line--surah-name .surah-header')).to be_present
    word = MushafWord.where(mushaf_id: mushaf.id, page_number: 2).order(:position_in_page).first
    char = page.at("#content .ayah-container .char[data-id='#{word.id}']")
    expect(char['data-location']).to eq(word.word.location)
    expect(char['data-position']).to eq(word.position_in_verse.to_s)
  end

  it 'reads the leading digits of a number, as scripts/export.js sends `mushaf_id=2}`' do
    get '/exports/mushaf_page', params: { mushaf_id: "#{mushaf.id}}", page_number: '7' }, headers: html
    expect(inertia.props).to include(fileName: "mushaf/#{mushaf.id}/7", pageNumber: 7)
  end

  it 'draws a mushaf page in an outline font' do
    get '/exports/mushaf_page', params: { mushaf_id: mushaf.id, page_number: 3, font: 'qpc-dotted' }, headers: html
    expect(inertia.props).to include(outlineFont: 'qpc-dotted')
    expect(inertia.props[:pages][:fonts].first[:sources].first[:url]).to include('KFGQPCDotFont')
  end

  it 'draws a set of pages and clamps the set and its size' do
    get '/exports/mushaf', params: { mushaf_id: mushaf.id, per_page: '5', page: '999' }, headers: html

    expect(inertia).to render_component('exports/MushafExportPage')
    last = (mushaf.pages_count / 5.0).ceil
    expect(inertia.props).to include(perPage: 5, page: last, pageCount: last, fileName: "mushaf/#{mushaf.id}/#{last}")
    expect(inertia.props[:pages][:pages].pluck(:number).last).to eq(mushaf.pages_count)
    expect(inertia.props[:pages][:mushafs]).to include(include(id: mushaf.id))
    expect(inertia.props[:pages][:mushafs].pluck(:id)).not_to include(undrawable.id)

    get '/exports/mushaf', params: { mushaf_id: mushaf.id, per_page: '1000' }, headers: html
    expect(inertia.props).to include(perPage: 50, page: 1)
    expect(inertia.props[:pages][:pages].size).to eq(50)
  end

  it 'leaves out the toolbar data on a bare page' do
    get '/exports/word', params: { word: '1:1:2', bare: '1' }, headers: html
    expect(inertia.props).to include(previousKey: nil, nextKey: nil)
    get '/exports/ayah', params: { ayah: '1:2', bare: '1' }, headers: html
    expect(inertia.props).to include(previousKey: nil, nextKey: nil)
    get '/exports/mushaf_page', params: { mushaf_id: mushaf.id, page_number: 2, bare: '1' }, headers: html
    expect(inertia.props[:pages][:mushafs]).to eq([])
    expect(inertia.props[:pages][:pages].size).to eq(1)
  end

  it 'answers 404 for a page the mushaf does not have, and for a number too large to read' do
    get '/exports/mushaf_page', params: { mushaf_id: mushaf.id, page_number: mushaf.pages_count + 1 }, headers: html
    expect(response).to have_http_status(:not_found)
    get '/exports/word', params: { word: '9999999999999999999' }, headers: html
    expect(response).to have_http_status(:not_found)
    get '/exports/ayah', params: { ayah: '99999999999999999999' }, headers: html
    expect(response).to have_http_status(:not_found)
    get '/exports/mushaf_page', params: { mushaf_id: '99999999999999999999' }, headers: html
    expect(response).to have_http_status(:not_found)
  end

  it 'draws no #content for a mushaf it cannot draw, so a capture fails' do
    SsrServer.with_ssr do
      get '/exports/mushaf_page', params: { mushaf_id: undrawable.id, page_number: 1 }, headers: html
    end

    expect(response).to have_http_status(:ok)
    expect(inertia.props[:pages]).to include(rendering: 'none')
    expect(response.parsed_body.at('#content')).to be_nil
    expect(response.body).to include('cannot be exported here')
  end

  it 'answers 404 for an unknown mushaf' do
    get '/exports/mushaf_page', params: { mushaf_id: 999_999 }, headers: html
    expect(response).to have_http_status(:not_found)
  end
end
