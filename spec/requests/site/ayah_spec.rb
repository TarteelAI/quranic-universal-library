# frozen_string_literal: true

require 'clone_helper'

RSpec.describe 'Ayah page (/ayah/:key)', type: :request do
  let(:inertia_headers) { { 'X-Inertia' => 'true', 'X-Inertia-Version' => InertiaRails.configuration.version.to_s } }
  let(:verse) { Verse.find_by!(verse_key: '2:255') }

  before { host! 'localhost' }

  def reload(tab, params = {})
    get '/ayah/2:255', params: { tab: }.merge(params),
                       headers: inertia_headers.merge('X-Inertia-Partial-Component' => 'site/AyahPage',
                                                      'X-Inertia-Partial-Data' => "#{tab_prop(tab)},tab,script",)
    inertia.props
  end

  def tab_prop(tab) = tab == 'ayah' ? 'text' : tab

  it 'renders the ayah on the server with its neighbours, the Ayah tab and an indexed head' do
    SsrServer.with_ssr { get '/ayah/2:255', headers: { 'Accept' => 'text/html' } }

    expect(response).to have_http_status(:ok)
    expect(inertia).to render_component('site/AyahPage')
    expect(inertia.props[:ayah]).to include(key: '2:255', number: 255, surah: 2, surahName: 'Al-Baqarah',
                                            previousKey: '2:254', nextKey: '2:256', text: verse.text_qpc_hafs,)
    expect(inertia.props[:surahs].size).to eq(114)
    expect(inertia.props).to include(tab: 'ayah', script: 'text_qpc_hafs', translations: nil, recitation: nil)
    expect(inertia.props[:text]).to include(rendering: 'text', text: verse.text_qpc_hafs)
    page = response.parsed_body
    expect(page.at('#app[data-server-rendered="true"] h1').text).to eq('Ayah 2:255')
    expect(page.at('head title').text).to eq('Surah Al-Baqarah 2:255 - QUL')
    expect(page.at('head meta[name="robots"]')['content']).to eq('index, follow')
  end

  it 'answers 404 for an unknown key' do
    get '/ayah/200:1', headers: { 'Accept' => 'text/html' }
    expect(response).to have_http_status(:not_found)
  end

  it 'draws the ayah in each kind of script' do
    expect(reload('ayah', script: 'text_uthmani_tajweed')[:text]).to include(rendering: 'html')
    glyph = reload('ayah', script: 'code_v4')[:text]
    expect(glyph).to include(rendering: 'glyph', colourPalette: true)
    expect(glyph[:glyphs].size).to eq(verse.words.count)
    expect(glyph[:fonts].first[:family]).to start_with('v4-tajweed-p')
    expect(reload('ayah', script: 'image')[:text][:imageUrl]).to be_present
    expect(reload('ayah', script: 'nope')[:script]).to eq('text_qpc_hafs')
  end

  it 'colours QPC Hafs Tajweed with the rule tags the page styles' do
    text = reload('ayah', script: 'text_qpc_hafs_tajweed')[:text]
    expect(text).to include(rendering: 'html')
    expect(text[:text]).to include('<rule class=')
    expect(text[:text]).not_to match(/<r[\s>]/)
  end

  it 'lists the ayahs a tafsir covers when it spans several' do
    rows = Tafsir.where(archived: false).where('start_verse_id <= :id AND end_verse_id >= :id', id: verse.id)
      .where('start_verse_id < end_verse_id').where(resource_content_id: ResourceContent.tafsirs.approved.select(:id))
      .order(:id).limit(2).to_a
    expect(rows).not_to be_empty
    entries = reload('tafsirs', tafsirs: rows.map(&:resource_content_id).join(','))[:tafsirs][:entries]
    rows.each do |row|
      keys = Verse.where(id: row.start_verse_id..row.end_verse_id).order(:verse_index).pluck(:verse_key)
      expect(entries.find { |entry| entry[:id] == row.resource_content_id }[:ayahs].pluck(:key)).to eq(keys)
    end
  end

  it 'leaves the ayah summary out of a partial reload' do
    expect(reload('words').keys).not_to include('ayah')
  end

  it 'loads only the open tab, with its choices' do
    props = reload('translations')
    expect(props.keys).to include('translations', 'tab')
    expect(props.keys).not_to include('ayah', 'text', 'tafsirs', 'recitation')
    expect(props[:translations][:selected]).to eq([Ayahs::Page::DEFAULT_TRANSLATION])
    expect(props[:translations][:entries].first[:html]).to be_present

    other = props[:translations][:choices].find { |choice| choice[:id] != Ayahs::Page::DEFAULT_TRANSLATION }
    chosen = reload('translations', translations: "#{other[:id]},999999999")[:translations]
    expect(chosen[:selected]).to eq([other[:id]])

    expect(reload('tafsirs')[:tafsirs][:entries]).not_to be_empty
    words = reload('words')[:words][:rows]
    expect(words.size).to eq(verse.words.words.count)
    expect(words.first).to include(position: 1, location: '2:255:1')
    expect(reload('theme')[:theme]).to have_key(:theme)
    expect(reload('transliteration')[:transliteration][:html]).to be_present
    expect(reload('topics')[:topics][:items]).to be_an(Array)
    audio = reload('recitation')[:recitation][:audio]
    expect(audio[:url]).to start_with('http')
    expect(audio[:ayahWords].pluck(:position)).to eq(verse.words.reorder(:position).pluck(:position))
  end

  it 'plays a recording in another riwayah without the Hafs words, and one whose riwayah is not recorded with them' do
    choice = reload('recitation')[:recitation][:selected].first
    recording = Audio::Recitation.find_by(resource_content_id: choice) ||
                Recitation.find_by!(resource_content_id: choice)
    audio = lambda do |riwayah|
      recording.update_columns(riwayah_id: riwayah&.id)
      Catalog::Derived.reset
      reload('recitation', reciter: choice)[:recitation][:audio]
    end

    expect(audio.call(Riwayah.find_by!(name: 'Warsh')))
      .to include(url: be_present, hafs: false, riwayah: 'Warsh', words: [], ayahWords: [])
    expect(audio.call(nil)).to include(hafs: true, riwayah: nil, ayahWords: be_present)
  end

  it 'leaves the old dialog to the tool pages: fetch, XHR and Turbo requests get the old answer' do
    get '/ayah/2:255', headers: { 'Accept' => 'text/vnd.turbo-stream.html, text/html, application/xhtml+xml' }
    expect(response.media_type).to eq('text/vnd.turbo-stream.html')

    get '/ayah/2:255', headers: { 'X-Requested-With' => 'XMLHttpRequest', 'Accept' => 'text/html' }
    expect(response).to have_http_status(:ok)
    expect(response.body).to include('turbo-frame id="ayah_info"')
    expect(response.body).not_to include('data-page')

    get '/ayah/2:255', headers: { 'Turbo-Frame' => 'ayah_info', 'Accept' => 'text/html' }
    expect(response.body).to include('turbo-frame id="ayah_info"')

    get '/ayah/2:255/translations', headers: { 'X-Requested-With' => 'XMLHttpRequest' }
    expect(response).to have_http_status(:ok)
  end
end
