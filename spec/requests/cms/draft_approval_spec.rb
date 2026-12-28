# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The Approve popup of the draft translations and draft tafsirs pages (Draft::ApprovalChecklist)
# and the run it starts (DraftContent::ApprovalRunJob).
RSpec.describe 'Draft approval checklist (CMS)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers
  include ActiveJob::TestHelper

  let(:english) { Language.find_by!(iso_code: 'en') }
  let(:resource) { Draft::TranslationTransfer.create_resource(name: 'Spec Checklist', language: english) }
  let(:admin) { create_account(role: :admin) }

  before do
    v = Verse.find_by!(verse_key: '1:1')
    Draft::Translation.create!(resource_content: resource, verse: v, draft_text: 'In the name of God', imported: false)
  end

  it 'shows what the drafts change and a changelog to edit' do
    sign_in admin
    get "/cms/resource_contents/#{resource.id}/approve_draft_form"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('Approve Spec Checklist', 'New ayahs', 'This update changed {ayahs}.',
                                     'Spec Checklist: updated to the latest version', 'has no Tarteel tag',)
  end

  it 'opens from the Approve button of the draft pages' do
    sign_in admin
    get '/cms/draft_translations'

    expect(response).to have_http_status(:ok)
    expect(response.body).to include("/cms/resource_contents/#{resource.id}/approve_draft_form")

    get '/cms/draft_tafsirs'
    expect(response).to have_http_status(:ok)
  end

  it 'offers the Tarteel export and its formats for a translation with the Tarteel tag' do
    ResourceTag.create!(tag: Tag.find_or_create_by!(name: 'Tarteel'), resource: resource)
    sign_in admin
    get "/cms/resource_contents/#{resource.id}/approve_draft_form"

    expect(response.body).to include('Export the Tarteel JSON and upload it to the CDN', 'Text chunks (new JSON)',
                                     'Nested array (old JSON)',)
  end

  it 'opens for a tafsir too' do
    tafsir = ResourceContent.tafsirs.first
    sign_in admin
    get "/cms/resource_contents/#{tafsir.id}/approve_draft_form"

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('Imported the new version of this tafsir')
  end

  it 'starts the run with the ticked steps' do
    sign_in admin

    expect do
      put "/cms/resource_contents/#{resource.id}/import_draft", params: {
        approved: true, checklist: 1, changelog_title: 'Title', changelog_text: 'Text', refresh_downloads: '1',
        notify_users: '0', tarteel_export: '1', tarteel_format: 'nested_array', other: 'ignored',
      }
    end.to have_enqueued_job(DraftContent::ApprovalRunJob).with(
      resource.id, admin.id,
      { 'changelog_title' => 'Title', 'changelog_text' => 'Text', 'refresh_downloads' => '1', 'notify_users' => '0',
        'tarteel_export' => '1', 'tarteel_format' => 'nested_array', },
    )
    expect(response).to redirect_to("/cms/draft_translations?q%5Bresource_content_id_eq%5D=#{resource.id}")
  end

  it 'keeps the plain approval without the checklist' do
    sign_in admin

    expect { put "/cms/resource_contents/#{resource.id}/import_draft", params: { approved: true } }
      .to have_enqueued_job(DraftContent::ApproveDraftTranslationJob).with(resource.id)
  end

  it 'is closed to an account that cannot manage the resource' do
    sign_in create_account
    get "/cms/resource_contents/#{resource.id}/approve_draft_form"

    expect(response).not_to have_http_status(:ok)
  end
end
