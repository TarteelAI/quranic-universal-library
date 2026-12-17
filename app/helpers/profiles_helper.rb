# frozen_string_literal: true

# Links from the profile page (Account::Profile) to the CMS and the contributor tools.
module ProfilesHelper
  def contribution_cms_url(item)
    return nil unless item

    polymorphic_path([:cms, item])
  rescue StandardError
    nil
  end

  def resource_tool(resource_content)
    return { label: nil, url: nil } unless resource_content

    case resource_content.sub_type
    when ResourceContent::SubType::Translation
      if resource_content.cardinality_type == ResourceContent::CardinalityType::OneWord
        { label: 'Word translation', url: word_translations_path(resource_id: resource_content.id) }
      else
        { label: 'Ayah translation', url: translations_path(resource_id: resource_content.id) }
      end
    when ResourceContent::SubType::Tafsir
      { label: 'Tafsir', url: tafsirs_path(resource_id: resource_content.id) }
    when ResourceContent::SubType::Transliteration
      { label: 'Transliteration', url: arabic_transliterations_path(resource_id: resource_content.id) }
    when ResourceContent::SubType::Audio
      audio_resource_tool(resource_content)
    when ResourceContent::SubType::Layout
      mushaf = Mushaf.find_by(resource_content_id: resource_content.id)
      { label: 'Mushaf layout', url: mushaf ? mushaf_layout_path(mushaf.id) : nil }
    when ResourceContent::SubType::Info
      { label: 'Surah info', url: surah_infos_path(language_id: resource_content.language_id) }
    when ResourceContent::SubType::Mutashabihat
      { label: 'Mutashabihat', url: morphology_phrases_path }
    else
      { label: resource_content.sub_type&.humanize, url: nil }
    end
  rescue StandardError
    { label: resource_content&.sub_type&.humanize, url: nil }
  end

  private

  def audio_resource_tool(resource_content)
    ayah_recitation = Recitation.find_by(resource_content_id: resource_content.id)
    return { label: 'Ayah audio', url: ayah_audio_files_path(id: ayah_recitation.id) } if ayah_recitation

    surah_recitation = Audio::Recitation.find_by(resource_content_id: resource_content.id)
    return { label: 'Surah audio', url: surah_audio_files_path(recitation_id: surah_recitation.id) } if surah_recitation

    { label: 'Audio', url: nil }
  end
end
