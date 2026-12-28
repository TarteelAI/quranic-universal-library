# frozen_string_literal: true

module DraftContent
  class ApproveDraftTranslationJob < ApproveDraftContentJob
    BATCH_SIZE = 1000

    private

    def import_from_legacy_table
      scope = Draft::Translation.includes(:foot_notes).where(resource_content_id: @resource.id)
      bulk_import(scope, Draft::Translation, footnotes: true)
    end

    def import_from_draft_content
      scope =
        if @draft_id
          Draft::Content.where(id: @draft_id)
        else
          Draft::Content.where(resource_content_id: @resource.id, imported: false)
        end

      bulk_import(scope, Draft::Content, footnotes: false)
    end

    def bulk_import(scope, draft_class, footnotes:)
      verse_ids = scope.distinct.pluck(:verse_id).compact
      verses = Verse.where(id: verse_ids).index_by(&:id)
      existing = Translation.where(resource_content_id: @resource.id, verse_id: verse_ids)
                            .pluck(:verse_id, :id, :text).to_h { |verse_id, id, text| [verse_id, [id, text]] }

      scope.find_in_batches(batch_size: BATCH_SIZE) do |batch|
        inserts = []
        updates = []
        imported_ids = []
        footnote_drafts = []
        live_footnotes = footnotes ? live_footnote_texts(batch) : {}

        batch.each do |draft|
          verse = verses[draft.verse_id]
          next unless verse

          id, live_text = existing[draft.verse_id]
          imported_ids << draft.id
          # A draft that is exactly the live translation leaves the live row as it is
          kind = approval_kind(draft, id, live_text, live_footnotes, footnotes)
          count_ayahs(kind, verse.verse_key)
          next if kind == :unchanged

          row = translation_row(draft, verse)

          if id
            updates << row.merge(id: id)
          else
            inserts << row
          end

          footnote_drafts << draft if footnotes && footnote_changes?(draft)
        end

        Translation.insert_all(inserts) if inserts.any?
        Translation.upsert_all(updates, unique_by: :id) if updates.any?

        import_footnotes(footnote_drafts) if footnote_drafts.any?

        draft_class.where(id: imported_ids).update_all(imported: true) if imported_ids.any?
      end
    end

    # The draft adds or updates footnotes, or drops live ones
    def footnote_changes?(draft)
      draft.foot_notes.present? || Array(draft.meta_value('removed-foot-note-ids')).any?
    end

    # What approving the draft does to the ayah whose live translation has this id (nil: none)
    def approval_kind(draft, id, live_text, live_footnotes, footnotes)
      return :unchanged if unchanged?(draft, live_text, live_footnotes, footnotes)

      id ? :updated : :created
    end

    def unchanged?(draft, live_text, live_footnotes, footnotes)
      if footnotes
        Draft::TranslationApproval.unchanged?(draft, live_text, live_footnotes)
      else
        Draft::TranslationApproval.same_text?(draft.draft_text, live_text)
      end
    end

    # { id => text } of the live footnotes this batch's draft footnotes update
    def live_footnote_texts(batch)
      ids = batch.flat_map { |draft| draft.foot_notes.map(&:foot_note_id) }.compact
      ids.any? ? FootNote.where(id: ids).pluck(:id, :text).to_h : {}
    end

    def translation_row(draft, verse)
      {
        verse_id: verse.id,
        resource_content_id: @resource.id,
        text: draft.draft_text.strip,
        language_id: @resource.language_id,
        language_name: @resource.language_name&.downcase || '',
        resource_name: @resource.name,
        priority: @resource.priority || 5,
        verse_key: verse.verse_key,
        chapter_id: verse.chapter_id,
        verse_number: verse.verse_number,
        juz_number: verse.juz_number,
        hizb_number: verse.hizb_number,
        rub_el_hizb_number: verse.rub_el_hizb_number,
        ruku_number: verse.ruku_number,
        surah_ruku_number: verse.surah_ruku_number,
        manzil_number: verse.manzil_number,
        page_number: verse.page_number
      }
    end

    def import_footnotes(footnote_drafts)
      verse_ids = footnote_drafts.map(&:verse_id)
      translations = Translation.where(resource_content_id: @resource.id, verse_id: verse_ids)
                                .index_by(&:verse_id)

      footnote_drafts.each do |draft|
        translation = translations[draft.verse_id]
        next unless translation

        footnote_resource_id = draft.foot_notes.first&.resource_content_id ||
                               @resource.meta_value('related-footnote-resource-id')

        text = translation.text
        draft.foot_notes.each do |draft_footnote|
          # A draft footnote that names a live footnote of this ayah updates it, as approving
          # one draft does (Draft::Translation#import!); the text already links it by that id
          live = draft_footnote.foot_note_id &&
                 FootNote.find_by(id: draft_footnote.foot_note_id, translation_id: translation.id)
          if live
            live.update_column(:text, draft_footnote.draft_text) if live.text != draft_footnote.draft_text
            next
          end

          footnote = FootNote.create!(
            text: draft_footnote.draft_text,
            translation: translation,
            language_id: @resource.language_id,
            language_name: @resource.language_name&.downcase || '',
            resource_content_id: footnote_resource_id
          )
          text = text.sub(/foot_note=(['"]?)#{draft_footnote.id}\1/, "foot_note=#{footnote.id}")
        end

        removed_ids = Array(draft.meta_value('removed-foot-note-ids')).map(&:to_i)
        FootNote.where(id: removed_ids, translation_id: translation.id).delete_all if removed_ids.any?

        translation.update_column(:text, text.strip) if text.strip != translation.text
      end
    end
  end
end
