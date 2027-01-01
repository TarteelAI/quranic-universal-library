# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Card previews (Previews::Card): the kind each catalog and type page card carries, and the JSON
# a card fetches from /resources/:type/:slug/preview once it is on screen. Resources are the
# snapshot clone's published ones.
RSpec.describe 'Card previews (/resources/:type/:slug/preview)', type: :request do
  include Devise::Test::IntegrationHelpers
  include DownloadFiles

  def published(type)
    DownloadableResource.published.where(resource_type: type).order(:id).preload(:resource_content)
  end

  def named(type, name)
    published(type).where('name LIKE ?', "#{name}%").first!
  end

  def preview_path(resource, type: resource.resource_type, version: nil)
    "/resources/#{type}/#{resource.to_param}/preview#{"?v=#{version}" if version}"
  end

  def layout
    named('mushaf-layout', 'KFGQPC V2 layout')
  end

  def shared
    'max-age=3600, public, stale-while-revalidate=86400, s-maxage=86400'
  end

  def card_preview(resource)
    get preview_path(resource)
    expect(response).to have_http_status(:ok)
    expect(response.media_type).to eq('application/json')
    response.parsed_body.deep_symbolize_keys
  end

  describe 'the new pages' do
    it 'gives each catalog result and type page card its preview kind, and no preview data' do
      get '/resources', params: { sort: 'name', page: 1 }
      results = inertia.props[:results]
      expect(results.pluck(:previewKind)).to eq(
        results.map { |result| Previews::Card::KINDS[result[:type]] },
      )
      expect(results.flat_map(&:keys).uniq.map(&:to_sym)).not_to include(:preview)

      { 'mushaf-layout' => 'layout', 'recitation' => 'recitation', 'quran-script' => 'script',
        'translation' => 'text', 'tafsir' => 'text', 'transliteration' => 'text', 'font' => 'font',
        'surah-info' => 'records', 'morphology' => 'records', }.each do |type, kind|
        get "/resources/#{type}"
        expect(inertia.props[:resources].pluck(:previewKind).uniq).to eq([kind]), type
      end
    end

    it "gives a layout's first page of ordinary text with its fonts, without the page navigation" do
      preview = card_preview(named('mushaf-layout', 'KFGQPC V2 layout'))

      expect(preview[:kind]).to eq('layout')
      expect(preview[:page]).to include(number: be > 2, fontCode: 'v2')
      expect(preview[:page][:textFont][:family]).to eq("v2-p#{preview[:page][:number]}")
      expect(preview[:page][:lines]).to all(include(centered: false, surahNumber: nil, bismillah: false))
      expect(preview[:page].keys).not_to include(:surahs, :pagesCount)
    end

    it "gives a surah recitation's Al-Fatihah file with its words and their times" do
      recitation = published('recitation').find do |resource|
        resource.resource_content.chapter? && resource.catalog_timing == 'word' && resource.catalog_riwayah &&
          resource.catalog_other_riwayah.nil?
      end
      preview = card_preview(recitation)

      expect(preview).to include(kind: 'recitation', granularity: 'surah',
                                 surah: { number: 1, name: 'Al-Fatihah', versesCount: 7 },)
      expect(preview[:tracks].size).to eq(1)
      expect(preview[:tracks]).to all(start_with('https://'))
      expect(preview.keys).not_to include(:ayahs, :surahs)
      expect(preview).to include(timing: 'word', hafs: true, durations: [be > 10_000])
      expect(preview[:font]).to include(family: 'qpc-hafs')
      expect(preview[:passage].pluck(:key)).to eq((1..7).map { |number| "1:#{number}" })
      preview[:passage].each do |ayah|
        expect(ayah[:times].map(&:first)).to all(be_between(1, ayah[:words].size))
        expect(ayah[:times].map(&:second)).to eq(ayah[:times].map(&:second).sort)
      end
    end

    it 'gives a recitation with letter timings its letters beside the words' do
      preview = card_preview(published('recitation').find { |resource| resource.catalog_timing == 'letter' })

      expect(preview).to include(timing: 'letter', hafs: true)
      timed = preview[:passage].select { |ayah| ayah[:letters].any? }
      expect(timed.size).to be >= 6
      timed.each do |ayah|
        expect(ayah[:letters].map(&:first).uniq).to eq((1..ayah[:words].size).to_a)
        expect(ayah[:times]).to be_present
      end
    end

    it 'sends no letters of a recitation on licence hold, nor with a recording in another riwayah' do
      held = Audio::Recitation.where(id: Audio::LetterTimings::LICENCE_HOLD).pluck(:resource_content_id)
      other = published('recitation').find { |resource| resource.catalog_timing == 'letter' }
      Audio::Recitation.where(resource_content_id: other.resource_content_id)
        .update_all(riwayah_id: Riwayah.find_by!(name: 'Warsh').id)
      Catalog::Derived.reset

      resources = published('recitation').where(resource_content_id: [*held, other.resource_content_id]).to_a
      expect(resources.size).to eq(3)
      resources.each do |resource|
        preview = card_preview(resource)
        expect(preview[:timing]).to eq('word')
        expect(preview[:passage].flat_map { |ayah| ayah[:letters] }).to eq([])
      end
    end

    it 'sends no words with a recitation in another riwayah, nor with one filed as not Hafs' do
      other = published('recitation').find(&:catalog_other_riwayah)
      filed = published('recitation').find do |resource|
        recitation = Audio::Recitation.find_by(resource_content_id: resource.resource_content_id)
        recitation&.riwayah.nil? && recitation&.section&.name == Previews::Recitation::NON_HAFS_SECTION
      end
      expect(other).to be_present

      [other, filed].compact.each do |resource|
        preview = card_preview(resource)
        expect(preview).to include(hafs: false, tracks: be_present)
        expect(preview[:passage].flat_map { |ayah| ayah[:words] }).to eq([])
      end
    end

    it 'sends the words with a recitation in Hafs, whatever its row is called' do
      recitation = published('recitation').find { |resource| resource.catalog_riwayah == HafsRiwayah.row_name }
      Riwayah.find_by!(name: HafsRiwayah.row_name).update_columns(slug: 'hafs', name: "Hafs 'an 'Asim")
      Catalog::Derived.reset

      preview = card_preview(recitation)
      expect(preview).to include(hafs: true, riwayah: "Hafs 'an 'Asim")
      expect(preview[:passage].first[:words]).to be_present
    end

    it 'keeps every recitation within the payload budget' do
      sizes = published('recitation').to_h do |resource|
        [resource.id, Previews::Card.for(resource).to_json.bytesize]
      end
      expect(sizes.values.max).to be < 4.kilobytes
    end

    it 'shows a script of another riwayah at the ayah its own numbers give the passage' do
      scripts = published('quran-script').select { |resource| resource.resource_content.meta_value('qirat').present? }
      expect(scripts).not_to be_empty

      scripts.each do |resource|
        preview = Previews::Card.for(resource)
        text = preview['ayah']['text'] || preview['ayah']['words'].pluck('text').join(' ')
        expect(Catalog::TextKey.call(text).delete(' ')).to start_with('الحمد'), resource.name
        expect(preview['riwayah']).to eq(resource.resource_content.meta_value('qirat'))
      end
    end

    it 'gives the first records of a dataset' do
      preview = card_preview(published('morphology').first)

      expect(preview).to include(kind: 'records')
      expect(preview[:records].size).to be_between(1, Previews::CardRecordsResource::RECORDS)
      expect(preview[:records]).to all(include(label: be_present))
    end

    it 'has no preview for a text that is blank for the passage' do
      translation = published('translation').find { |resource| resource.cardinality_type == '1_ayah' }
      verse = Verse.find_by!(verse_key: '1:2')
      Translation.where(resource_content_id: translation.resource_content_id, verse_id: verse.id)
        .update_all(text: '<p> </p>')

      get preview_path(translation)
      expect(response).to have_http_status(:not_found)
    end

    it 'gives an ayah-by-ayah recitation one Al-Fatihah file per ayah, in order' do
      preview = card_preview(published('recitation').find { |resource| resource.resource_content.one_ayah? })

      expect(preview).to include(kind: 'recitation', granularity: 'ayah')
      expect(preview[:tracks].size).to eq(7)
      expect(preview[:tracks]).to all(start_with('https://'))
    end

    it 'gives ayah 1:2 of a Quran script in its text and font' do
      preview = card_preview(named('quran-script', 'QPC Hafs script - Ayah by Ayah'))

      expect(preview).to include(kind: 'script', granularity: 'ayah', rendering: 'text')
      expect(preview[:ayah]).to include(key: '1:2', text: Verse.find_by!(verse_key: '1:2').text_qpc_hafs)
      expect(preview[:fonts].pluck(:family)).to eq(['qpc-hafs'])
    end

    it 'gives ayah 1:2 of a translation with its text, language and direction' do
      translation = published('translation').find do |resource|
        resource.resource_content&.language&.iso_code == 'en' && !resource.resource_content.one_word?
      end
      preview = card_preview(translation)

      expect(preview).to include(kind: 'text', granularity: 'ayah', locale: { code: 'en', direction: 'ltr' })
      expect(preview[:entry]).to include(key: '1:2', text: be_present)
      expect(preview[:entry][:ayahs]).to eq([{ key: '1:2', text: Verse.find_by!(verse_key: '1:2').text_uthmani }])
    end

    it "gives a tafsir's entry for ayah 1:2 cut to the card's length, without footnotes" do
      tafsir = published('tafsir').find do |resource|
        Previews.for(resource, Previews::Card::QUERY).entries.any? { |entry| entry.text.to_s.size > 1000 }
      end
      preview = card_preview(tafsir)

      expect(preview).to include(kind: 'text', granularity: 'ayah')
      expect(preview[:entry][:ayahs].pluck(:key)).to include('1:2')
      expect(preview[:entry]).to include(truncated: true, footnotes: [])
      expect(Nokogiri::HTML5.fragment(preview[:entry][:text]).text.size).to be <= Previews::Card::TEXT_LIMIT
    end

    it 'gives ayah 1:2 of a transliteration in Latin letters' do
      preview = card_preview(published('transliteration').find { |resource| !resource.resource_content.one_word? })

      expect(preview).to include(kind: 'text', granularity: 'ayah')
      expect(preview[:entry]).to include(key: '1:2', text: be_present)
    end

    it "gives the start of a font's sample in the font" do
      font = named('font', 'QPC Hafs')
      preview = card_preview(font)

      expect(preview).to include(kind: 'font', fontCode: nil)
      expect(preview[:font][:family]).to be_present
      expect(preview[:text].split.size).to be_between(1, Previews::CardFontResource::SAMPLE_WORDS)
    end

    it "gives a page font's first line of page 1 in the file of page 1" do
      preview = card_preview(named('font', 'QPC V2 Font'))

      expect(preview).to include(kind: 'font', fontCode: 'v2')
      expect(preview[:font]).to include(family: 'v2-p1', perPage: true)
      expect(preview[:text]).to be_present
    end

    it 'is internal, and kept by the browser only without the current version' do
      get preview_path(layout)

      expect(response.headers['X-Robots-Tag']).to eq('noindex')
      expect(response.headers['Cache-Control']).to eq('max-age=3600, private')
      expect(response.headers['Set-Cookie']).to be_nil

      get preview_path(layout, version: 'x')
      expect(response.headers['Cache-Control']).to eq('max-age=3600, private')
    end

    it 'gives each card the version of its preview URL, which changes with the resource and its content row' do
      get "/resources/#{layout.resource_type}"
      card = inertia.props[:resources].find { |resource| resource[:id] == layout.id }
      expect(card[:previewVersion]).to eq(Previews::Card.version(layout)).and match(/\A\h{12}\z/)

      get '/resources', params: { q: layout.name }
      expect(inertia.props[:results].find { |result| result[:id] == layout.id }[:previewVersion])
        .to eq(card[:previewVersion])
      get '/resources/surah-info'
      expect(inertia.props[:resources].pluck(:previewVersion)).to all(match(/\A\h{12}\z/))

      resource = layout
      resource.updated_at += 1.minute
      edited = Previews::Card.version(resource)
      expect(edited).not_to eq(card[:previewVersion])
      resource.resource_content.updated_at += 1.minute
      expect(Previews::Card.version(resource)).not_to eq(edited)
    end

    # Forgery protection is off in test; on, inertia_rails would add its XSRF cookie to an XHR answer.
    it 'is shared with a version, the same for every visitor, and writes no cookie' do
      ActionController::Base.allow_forgery_protection = true
      path = preview_path(layout, version: Previews::Card.version(layout))
      get path
      anonymous = response.body
      expect(response.headers['Cache-Control']).to eq(shared)
      expect(response.headers['Set-Cookie']).to be_nil
      get path, headers: { 'If-None-Match' => response.headers['ETag'] }
      expect(response).to have_http_status(:not_modified)

      sign_in create_account(role: :admin)
      get path, headers: { 'Accept' => 'text/html', 'X-Requested-With' => 'XMLHttpRequest' }
      expect(response.body).to eq(anonymous)
      expect(response.headers['Cache-Control']).to eq(shared)
      expect(response.headers['Set-Cookie']).to be_nil
    ensure
      ActionController::Base.allow_forgery_protection = false
    end

    # A remembered visitor whose session has gone would be signed in again (and the sign-in
    # recorded) by anything that asks Warden for the user.
    it 'does not sign in a remembered visitor' do
      user = create_account
      post '/users/sign_in',
           params: { user: { email: user.email, password: DownloadFiles::PASSWORD, remember_me: '1' } }
      expect(cookies['remember_user_token']).to be_present
      cookies.delete('_quran_com-community_session')
      signed_in = user.reload.sign_in_count

      get preview_path(layout, version: 'x')

      expect(response).to have_http_status(:ok)
      expect(response.headers['Set-Cookie']).to be_nil
      expect(user.reload.sign_in_count).to eq(signed_in)
    end

    it 'keeps a restricted resource out of shared caches' do
      override_catalog(layout, 'copyright' => 'Spec restriction')

      get preview_path(layout, version: Previews::Card.version(layout))

      expect(response).to have_http_status(:ok)
      expect(response.headers['Cache-Control']).to eq('max-age=3600, private')
    end

    it 'is a 404 kept by no cache for an unpublished resource' do
      resource = layout
      resource.update_columns(published: false)

      get preview_path(resource, version: 'x')

      expect(response).to have_http_status(:not_found)
      expect(response.headers['Cache-Control']).not_to include('public')
    end

    # A preview that answers after the sign-in page would otherwise put back the session it was
    # sent with, and sign-in would lose its return path.
    it 'leaves the session cookie of a visitor who has one alone' do
      get '/users/sign_in', params: { user_return_to: '/resources/mushaf-layout' }
      expect(response.headers['Set-Cookie']).to include('_quran_com-community_session=')

      get preview_path(layout)

      expect(response).to have_http_status(:ok)
      expect(response.headers['Set-Cookie']).to be_nil
    end

    it 'is a 404 for a layout without a font, a wrong type and an unknown slug' do
      paths = [
        preview_path(named('mushaf-layout', 'Ligature Basd SVG Mushaf')),
        preview_path(layout, type: 'translation'),
        '/resources/translation/no-such-resource/preview',
      ]

      paths.each do |path|
        get path
        expect(response).to have_http_status(:not_found), path
        expect(response.body).to be_empty
      end
    end

    it 'answers for every published resource of the types with card previews, or says there is none' do
      counts = Hash.new(0)
      published(Previews::Card::KINDS.keys).each do |resource|
        preview = Previews::Card.for(resource)
        kind = Previews::Card.kind(resource.resource_type)
        expect(preview.nil? || preview['kind'] == kind).to be(true), "#{resource.id}: #{preview}"
        counts["#{resource.resource_type} #{preview ? 'preview' : 'none'}"] += 1
      end

      RSpec.configuration.reporter.message("Card previews: #{counts.sort.map do |key, count|
                                                               "#{key} #{count}"
                                                             end.join(', ')}")
      expect(counts.keys.grep(/preview\z/).map { |key| key.split.first }).to match_array(Previews::Card::KINDS.keys)
    end
  end
end
