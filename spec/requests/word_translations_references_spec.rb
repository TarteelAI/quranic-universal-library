# frozen_string_literal: true

require 'qiraat_helper'

# The ayah translations shown beside the words. Zhuyin, Pinyin and Simplified
# Chinese have word-by-word resources but no ayah translation of their own, so
# they show the references flagged for Chinese (185).
RSpec.describe 'Word-by-word tool reference translations', type: :request do
  let(:verse) { Verse.find_by!(verse_key: '1:4') }

  before do
    sign_in_admin
    [38, 185, 195, 196, 197].each do |id|
      Language.create!(id: id, name: "spec language #{id}", iso_code: "spec-#{id}") unless Language.exists?(id)
    end
    add_reference(185, 'Chinese reference')
    add_reference(38, 'English reference')
  end

  def create_resource(language_id, cardinality, resource_type, meta_data = {})
    ResourceContent.create!(name: "spec #{resource_type} #{language_id}", sub_type: ResourceContent::SubType::Translation,
                            cardinality_type: cardinality, resource_type: resource_type, language_id: language_id,
                            language_name: "spec #{language_id}", approved: true, priority: 1, meta_data: meta_data,)
  end

  def add_reference(language_id, text)
    reference = create_resource(language_id, ResourceContent::CardinalityType::OneVerse, 'Verse',
                                { 'wbw-reference' => 'yes' })
    Translation.new(resource_content_id: reference.id, verse_id: verse.id, language_id: language_id, text: text,
                    resource_name: reference.name,).save!(validate: false)
  end

  def open_tool(language_id)
    resource = create_resource(language_id, ResourceContent::CardinalityType::OneWord, 'Word')
    get "/word_translations/new?resource_id=#{resource.id}&ayah=1:4"
  end

  { 185 => 'Chinese', 195 => 'Zhuyin', 196 => 'Pinyin', 197 => 'Simplified Chinese' }.each do |language_id, name|
    it "shows the Chinese references for #{name}" do
      open_tool(language_id)
      expect(response).to have_http_status(:ok)
      expect(response.body).to include('Chinese reference')
      expect(response.body).not_to include('English reference')
    end
  end

  it 'opens the ayah page of Pinyin with the Chinese references' do
    resource = create_resource(196, ResourceContent::CardinalityType::OneWord, 'Word')
    get "/word_translations/#{verse.id}?resource_id=#{resource.id}"
    expect(response).to have_http_status(:ok)
    expect(response.body).to include('Chinese reference')
  end

  it 'opens the ayah page of a language without references' do
    Language.create!(id: 9001, name: 'spec language 9001', iso_code: 'spec-9001') unless Language.exists?(9001)
    resource = create_resource(9001, ResourceContent::CardinalityType::OneWord, 'Word')
    get "/word_translations/#{verse.id}?resource_id=#{resource.id}"
    expect(response).to have_http_status(:ok)
  end

  it 'keeps the Chinese references out of other languages' do
    open_tool(38)
    expect(response).to have_http_status(:ok)
    expect(response.body).to include('English reference')
    expect(response.body).not_to include('Chinese reference')
  end
end
