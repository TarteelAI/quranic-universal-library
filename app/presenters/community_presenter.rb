class CommunityPresenter < ApplicationPresenter
  DOCS_INDEX_DESCRIPTION = "Everything you need to download QUL resources, integrate them in your app, and contribute back to the project — datasets, data models, tutorials and API reference.".freeze

  def meta_title
    case action_name
    when 'compare_audio'
      'QUL · Compare audio'
    when 'compare_font'
      'QUL · Compare fonts'
    when 'gapless_ayah_extractor'
      'QUL · Gapless ayah extractor'
    when 'docs'
      docs_meta_title
    else
      'Quranic Universal Library'
    end
  end

  def meta_description
    docs_meta_description if action_name == 'docs'
  end

  def meta_keywords
    "Quran data, Quran json data, Quran tools directory, digital Quran resources, Quran API tools, Tajweed editor, audio timestamp editor, translation proofreading, corpus analysis, Quranic developer toolkit"
  end

  private

  def docs_meta_title
    title = docs_page&.title.presence || docs_tag&.name.presence
    segments = [title, docs_category&.title].compact.uniq
    segments << 'QUL Documentation'
    segments.join(' — ')
  end

  def docs_meta_description
    docs_page&.description.presence ||
      docs_tag&.description.presence ||
      docs_category&.description.presence ||
      DOCS_INDEX_DESCRIPTION
  end

  def docs_page
    context.instance_variable_get(:@docs_page)
  end

  def docs_category
    context.instance_variable_get(:@docs_category)
  end

  def docs_tag
    context.instance_variable_get(:@docs_tag)
  end
end
