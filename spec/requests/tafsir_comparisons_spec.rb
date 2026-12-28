# frozen_string_literal: true

require 'clone_helper'

RSpec.describe 'Comparing two tafsirs', type: :request do
  before { host! 'localhost' }

  # A tafsir entry, and another tafsir that explains the same ayahs
  let(:tafsir) { Tafsir.where(archived: false).order(:id).first }
  let(:resource) { tafsir.get_resource_content }
  let(:other_tafsir) do
    Tafsir
      .where(archived: false)
      .where.not(resource_content_id: resource.id)
      .where('start_verse_id <= ? AND end_verse_id >= ?', tafsir.end_verse_id, tafsir.start_verse_id)
      .order(:id)
      .first
  end
  let(:other_resource) { other_tafsir.get_resource_content }

  it 'offers the comparison in the Change view menu' do
    get "/tafsirs/#{tafsir.id}", params: { resource_id: resource.id }

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('Compare with another tafsir')
    expect(response.body).to include("/tafsirs/#{tafsir.id}/compare_options?resource_id=#{resource.id}")
  end

  it 'lists the other tafsirs in the popup' do
    get "/tafsirs/#{tafsir.id}/compare_options", params: { resource_id: resource.id }

    expect(response).to have_http_status(:ok)
    page = response.parsed_body
    expect(page.at_css('#title').text).to include('Compare with another tafsir')
    expect(page.at_css('form')['action']).to eq("/tafsirs/#{tafsir.id}/compare")

    options = page.css('#body select[name="compare_id"] option').pluck('value')
    expect(options).to include(other_resource.id.to_s)
    expect(options).not_to include(resource.id.to_s)
  end

  it 'shows both tafsirs side by side' do
    get "/tafsirs/#{tafsir.id}/compare", params: { resource_id: resource.id, compare_id: other_resource.id }

    expect(response).to have_http_status(:ok)
    page = response.parsed_body
    expect(page.at_css('#left-side').text).to include(resource.name.strip)
    expect(page.at_css('#right-side').text).to include(other_resource.name.strip)
    other_link = "/tafsirs/#{other_tafsir.id}?resource_id=#{other_resource.id}"
    expect(page.at_css("#right-side a[href='#{other_link}']")).to be_present
    expect(page.at_css('#resize-handler')).to be_present
  end

  it 'says so when the other tafsir has nothing for these ayahs' do
    empty = ResourceContent.tafsirs.where.not(id: Tafsir.select(:resource_content_id)).order(:id).first
    skip 'every tafsir resource has entries' unless empty

    get "/tafsirs/#{tafsir.id}/compare", params: { resource_id: resource.id, compare_id: empty.id }

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('has no tafsir for these ayahs')
  end

  it 'goes back to the tafsir when no second tafsir is picked' do
    get "/tafsirs/#{tafsir.id}/compare", params: { resource_id: resource.id }

    expect(response).to redirect_to("/tafsirs/#{tafsir.id}?resource_id=#{resource.id}")
  end

  it 'does not compare a tafsir with itself' do
    get "/tafsirs/#{tafsir.id}/compare", params: { resource_id: resource.id, compare_id: resource.id }

    expect(response).to redirect_to("/tafsirs/#{tafsir.id}?resource_id=#{resource.id}")
  end
end
