class TafsirPresenter < ResourcePresenter
  include RiwayahSelection # riwayah context for the proofreading tool (P6.5)

  def page_title
    case action_name
    when 'index'
      "Ayah tafsir proofreading"
    when 'show'
      "#{resource_name} - #{verse_key}"
    when 'edit'
      "Suggest a fix: #{verse_key} - #{resource_name}"
    else
      "Ayah tafsir proofreading"
    end
  end

  def meta_title
    case action_name
    when 'index'
      "Tafsir proofreading Tool"
    when 'show', 'edit'
      "#{resource_name} - #{verse_key}"
    else
      "Tafsir proofreading Tool"
    end
  end

  def meta_description
    case action_name
    when 'index'
      "Collaborate to improve Quran Tafsir. Spot and fix typos, clarity issues, or OCR errors in translated ayahs across multiple languages."
    when 'show'
      default_description
    when 'edit'
      "Edit Tafsir for Ayah #{verse_key} in #{resource_name}. Submit suggestions for improvements."
    else
      default_description
    end
  end

  def meta_keywords
    case action_name
    when 'index'
      'Quran Tafsir, proofreading'
    else
      "Quran Tafsir, #{verse_key}, #{resource_name}, proofreading, Tafsir review"
    end
  end

  # The ayah asked for, when it has no tafsir
  # Pass nil for an ayah without tafsir, then it's suggestions to add one
  def pending_suggestions(tafsir)
    drafts = Draft::Tafsir.pending_contributions.where(resource_content_id: resource.id).includes(:user).order(:created_at)

    if tafsir
      drafts.where(tafsir_id: tafsir.id)
    else
      verse_id = requested_verse.id
      drafts.where(tafsir_id: nil).where('start_verse_id <= :id AND end_verse_id >= :id', id: verse_id)
    end
  end

  def requested_verse
    @requested_verse ||= Verse.find_by(verse_key: params[:verse_key].to_s.downcase)
  end

  # The ayah picked in the index filters
  def filtered_verse
    return if params[:filter_chapter].blank? || params[:verse_number].blank?

    @filtered_verse ||= Verse.find_by(verse_key: "#{params[:filter_chapter].to_i}:#{params[:verse_number].to_i}")
  end

  private

  def verse_key
    @translation&.verse&.verse_key || "Ayah"
  end

  def resource_name
    @resource&.name || "Tafsir"
  end

  def default_description
    "Review translation for Ayah #{verse_key} in #{resource_name}. Verify accuracy and suggest improvements."
  end
end
