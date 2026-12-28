# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Moving draft translations between databases (Draft::TranslationTransfer): the export from a
# translation's CMS page, and the import form of /cms/draft_translations, which makes the drafts in
# an existing translation or a new one. The file holds no database ids.
RSpec.describe 'Draft translations export and import (CMS)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:english) { Language.find_by!(iso_code: 'en') }
  let(:verse) { Verse.find_by!(verse_key: '1:2') }

  def new_translation(name)
    Draft::TranslationTransfer.create_resource(name: name, language: english, author_name: 'Spec Author')
  end

  def upload(data)
    Rack::Test::UploadedFile.new(StringIO.new(JSON.generate(data)), 'application/json',
                                 original_filename: 'drafts.json',)
  end

  # A draft of 1:2 with two footnotes, the way the PDF import and the old sync make them: the
  # markers name the draft footnotes by id
  def draft_with_footnotes(resource, footnote_resource)
    draft = Draft::Translation.create!(resource_content: resource, verse: verse, draft_text: 'Praise',
                                       imported: false, meta_data: { 'source' => 'spec' },)
    first = Draft::FootNote.create!(draft_translation: draft, resource_content: footnote_resource,
                                    draft_text: 'First note',)
    second = Draft::FootNote.create!(draft_translation: draft, resource_content: footnote_resource,
                                     draft_text: 'Second note',)
    draft.update_columns(draft_text: "Praise#{marker(second.id, 1)} be to God#{marker(first.id, 2)}")
    draft
  end

  def marker(id, label)
    "<sup foot_note=#{id}>#{label}</sup>"
  end

  before { sign_in create_account(role: :admin) }

  it 'exports the drafts with the resource described and no ids' do
    source = new_translation('Spec Source')
    footnotes = new_translation('Spec Source footnotes')
    source.update_column(:meta_data, { 'related-footnote-resource-id' => footnotes.id })
    draft_with_footnotes(source, footnotes)

    get "/cms/resource_contents/#{source.id}/export_draft_translations"

    data = response.parsed_body
    expect(data).to include('format' => 'qul-draft-translations', 'version' => 2)
    expect(data['resource']).to include('name' => 'Spec Source', 'author' => 'Spec Author',
                                        'language' => { 'iso_code' => 'en', 'name' => english.name },
                                        'footnotes' => 'Spec Source footnotes',)
    expect(data).not_to have_key('resource_content_id')
    row = data['translations'].sole
    # footnotes in the order the text marks them
    expect(row).to include('verse_key' => '1:2', 'foot_notes' => ['Second note', 'First note'],
                           'draft_text' => "Praise#{marker('"__FN_1__"', 1)} be to God#{marker('"__FN_2__"', 2)}",)
    expect(response.body).not_to match(/foot_note=["']?\d/)
  end

  it 'imports into a new translation and makes its footnote resource' do
    source = new_translation('Spec Source')
    draft_with_footnotes(source, source)
    data = Draft::TranslationTransfer.export(source)

    expect do
      post '/cms/draft_translations/import_file',
           params: { draft_file: upload(data), target: 'new', name: 'Spec Imported', language_id: english.id,
                     author_name: 'Spec Author', description: 'From the spec.', licence_id: Licence.first.id, }
    end.to change(ResourceContent, :count).by(2)

    resource = ResourceContent.find_by!(name: 'Spec Imported')
    footnotes = ResourceContent.find_by!(name: 'Spec Imported footnotes')
    expect(response).to redirect_to(cms_draft_translations_path(q: { resource_content_id_eq: resource.id,
                                                                     imported_eq: false, }))
    expect(resource).to have_attributes(language: english, description: 'From the spec.', approved: false,
                                        sub_type: ResourceContent::SubType::Translation,)
    expect(resource.author.name).to eq('Spec Author')
    expect(resource.resource_licence.licence).to eq(Licence.first)
    expect(resource.reload.meta_value('related-footnote-resource-id').to_i).to eq(footnotes.id)
    expect(footnotes.sub_type).to eq(ResourceContent::SubType::FootNote)

    draft = Draft::Translation.find_by!(resource_content: resource, verse: verse)
    notes = draft.foot_notes.order(:id)
    expect(notes.map(&:draft_text)).to eq(['Second note', 'First note'])
    expect(notes.map(&:resource_content_id).uniq).to eq([footnotes.id])
    expect(draft).to have_attributes(footnotes_count: 2, imported: false,
                                     draft_text: "Praise#{marker(notes[0].id, 1)} be to God#{marker(notes[1].id, 2)}",)
  end

  it 'imports into an existing translation and links the drafts to its live footnotes in order' do
    resource = new_translation('Spec Live')
    footnotes = new_translation('Spec Live footnotes')
    live = Translation.new(resource_content_id: resource.id, verse: verse, verse_key: '1:2', text: 'Old',
                           language: english,)
    live.save!(validate: false)
    kept, removed = Array.new(2) do |i|
      FootNote.new(translation: live, resource_content_id: footnotes.id, text: "Old note #{i}",
                   language: english,).tap do |note|
        note.save!(validate: false)
      end
    end
    file = { 'translations' => [{ 'verse_key' => '1:2', 'draft_text' => 'New<sup foot_note="__FN_1__">1</sup>',
                                  'foot_notes' => ['New note'], }] }

    post '/cms/draft_translations/import_file',
         params: { draft_file: upload(file), target: 'existing', resource_content_id: resource.id }

    draft = Draft::Translation.find_by!(resource_content: resource, verse: verse)
    note = draft.foot_notes.sole
    expect(note).to have_attributes(foot_note_id: kept.id, resource_content_id: footnotes.id, draft_text: 'New note')
    expect(draft).to have_attributes(current_text: 'Old', translation_id: live.id,
                                     draft_text: "New<sup foot_note=#{kept.id}>1</sup>",)
    expect(draft.meta_value('removed-foot-note-ids')).to eq([removed.id])
    expect(ResourceContent.where(name: 'Spec Live footnotes footnotes')).to be_empty
  end

  it 'still imports a file of the first format, ignoring its ids' do
    resource = new_translation('Spec First Format')
    file = { 'resource_content_id' => 1, 'translations' => [{
      'verse_key' => '1:2', 'draft_text' => 'Text<sup foot_note=999999>1</sup>',
      'foot_notes' => [{ 'id' => 999_999, 'resource_content_id' => 1, 'draft_text' => 'A note' }],
    }], }

    post '/cms/draft_translations/import_file',
         params: { draft_file: upload(file), target: 'existing', resource_content_id: resource.id }

    note = Draft::Translation.find_by!(resource_content: resource, verse: verse).foot_notes.sole
    expect(note.resource_content_id).to eq(ResourceContent.find_by!(name: 'Spec First Format footnotes').id)
    expect(note.draft_translation.draft_text).to eq("Text<sup foot_note=#{note.id}>1</sup>")
  end

  it 'refuses a file that is not an export, and a new translation without a name' do
    post '/cms/draft_translations/import_file',
         params: { draft_file: Rack::Test::UploadedFile.new(StringIO.new('nope'), 'application/json', original_filename: 'nope.json'), target: 'existing' }
    expect(flash[:alert]).to eq('The file is not valid JSON.')

    expect do
      post '/cms/draft_translations/import_file',
           params: { draft_file: upload({ 'translations' => [] }), target: 'new', language_id: english.id }
    end.not_to change(ResourceContent, :count)
    expect(flash[:alert]).to eq('A new resource needs a name.')
  end

  it 'shows the import form with the translation chosen' do
    resource = new_translation('Spec Form')

    get "/cms/draft_translations/import_file_form?resource_content_id=#{resource.id}"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include(%(<option selected="selected" value="#{resource.id}">Spec Form))
  end
end
