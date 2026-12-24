# frozen_string_literal: true

module Draft
  # Checks the pending draft translations of one resource against the Quran and the live text,
  # for the Validate popup of /cms/draft_translations.
  #
  # Every ayah lands in one group: missing (no pending draft), empty (a draft with no text),
  # new (a draft where the resource has no live text), same (the draft equals the live text,
  # ignoring spaces at the ends) or changed. Ayahs with more than one pending draft are listed too.
  class TranslationValidation
    Ayah = Struct.new(:verse_id, :verse_key, :draft_id, keyword_init: true)
    GROUPS = [:missing, :empty, :new_text, :same, :changed].freeze

    attr_reader :resource, :duplicates, *GROUPS

    def initialize(resource)
      @resource = resource
      GROUPS.each { |group| instance_variable_set(:"@#{group}", []) }
      @duplicates = []
      run
    end

    def issues?
      missing.any? || empty.any? || duplicates.any?
    end

    def drafts_count
      empty.size + new_text.size + same.size + changed.size
    end

    # The live text of the missing ayahs, by verse id, so the popup shows what the draft lacks
    def missing_live_texts
      @missing_live_texts ||= ::Translation.where(resource_content_id: resource.id, verse_id: missing.map(&:verse_id))
        .pluck(:verse_id, :text).to_h
    end

    private

    def run
      drafts = Draft::Translation.where(resource_content_id: resource.id, imported: false)
        .order(:id).pluck(:verse_id, :id, :draft_text).group_by(&:first)
      live = ::Translation.where(resource_content_id: resource.id).pluck(:verse_id, :text).to_h

      Verse.order(:verse_index).pluck(:id, :verse_key).each do |verse_id, verse_key|
        sort(Ayah.new(verse_id: verse_id, verse_key: verse_key), drafts[verse_id], live[verse_id])
      end
    end

    # rows: the ayah's pending drafts, oldest first; the newest one is checked
    def sort(ayah, rows, live_text)
      return missing << ayah if rows.blank?

      _, ayah.draft_id, text = rows.last
      duplicates << ayah if rows.size > 1
      group_for(text, live_text) << ayah
    end

    def group_for(text, live_text)
      if text.blank? then empty
      elsif live_text.blank? then new_text
      elsif text.strip == live_text.strip then same
      else changed
      end
    end
  end
end
