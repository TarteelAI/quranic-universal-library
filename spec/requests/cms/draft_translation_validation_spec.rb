# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The Validate popup of /cms/draft_translations (Draft::TranslationValidation): which ayahs a
# translation's pending drafts miss, change or leave the same as the live text.
RSpec.describe 'Draft translations validation (CMS)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:english) { Language.find_by!(iso_code: 'en') }
  let(:resource) do
    Draft::TranslationTransfer.create_resource(name: 'Spec Validation', language: english)
  end

  def verse(key) = Verse.find_by!(verse_key: key)

  def live(key, text)
    v = verse(key)
    Translation.create!(resource_content_id: resource.id, verse_id: v.id, verse_key: key, text: text,
                        language_id: english.id, chapter_id: v.chapter_id, verse_number: v.verse_number,)
  end

  def draft(key, text)
    Draft::Translation.create!(resource_content: resource, verse: verse(key), draft_text: text, imported: false)
  end

  before do
    host! 'localhost'
    sign_in create_account(role: :admin)
  end

  it 'groups every ayah as missing, empty, same, changed or new' do
    live('1:1', 'In the name of God')
    live('1:2', 'Praise be to God')
    live('1:3', 'The Gracious')
    draft('1:2', 'Praise be to God ')
    draft('1:3', 'The Most Gracious')
    draft('1:4', 'Master of the Day')
    draft('1:5', '')

    validation = Draft::TranslationValidation.new(resource)

    expect(validation.same.map(&:verse_key)).to eq(['1:2'])
    expect(validation.changed.map(&:verse_key)).to eq(['1:3'])
    expect(validation.new_text.map(&:verse_key)).to eq(['1:4'])
    expect(validation.empty.map(&:verse_key)).to eq(['1:5'])
    expect(validation.missing.size).to eq(Verse.count - 4)
    expect(validation.missing.first.verse_key).to eq('1:1')
    expect(validation.missing_live_texts.values).to eq(['In the name of God'])
  end

  it 'lists an ayah with two pending drafts once, linked to the newest' do
    draft('1:1', 'Old')
    newest = draft('1:1', 'New')

    validation = Draft::TranslationValidation.new(resource)

    expect(validation.duplicates.map(&:draft_id)).to eq([newest.id])
    expect(validation.new_text.map(&:draft_id)).to eq([newest.id])
  end

  it 'renders the popup with the missing ayahs and their live text' do
    live('1:1', 'In the name of God')
    draft('1:2', 'Praise be to God')

    get '/cms/draft_translations/validate', params: { resource_content_id: resource.id }

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('Spec Validation', 'Missing ayahs', '1:1', 'Live: In the name of God',
                                     "/cms/draft_translations/#{Draft::Translation.last.id}",)
  end
end
