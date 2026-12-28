# frozen_string_literal: true

module Draft
  # Moves the draft translations of one resource to another database, as a JSON file.
  #
  # The file holds no database ids, because the other database has its own: the resource is
  # described (name, language, author, description, licence) so the import can create it, ayahs
  # are named by verse key, and a footnote marker in the text names the footnote by its place in
  # the ayah's footnote list (`<sup foot_note="__FN_2__">2</sup>`). The import links the
  # footnotes to the target's live ones by place and puts them on the target's footnote resource,
  # which it creates when the target has none.
  #
  # Files from the first export format (`foot_note=<id>` markers and footnote ids) still import.
  class TranslationTransfer
    FORMAT = 'qul-draft-translations'
    VERSION = 2
    MARKER = %r{<sup foot_note=["']?(?<id>\d+)["']?>(?<label>[^<]*)</sup>}
    PLACEHOLDER = '__FN_%d__'

    class Error < StandardError; end

    Result = Struct.new(:resource, :footnote_resource, :created, :updated, :skipped, keyword_init: true)

    def self.export(resource)
      new.export(resource)
    end

    # The resource the file describes, for the import form (nil for a first-format file)
    def self.described_resource(data)
      data['resource'] if data.is_a?(Hash) && data['resource'].is_a?(Hash)
    end

    def self.parse(json)
      data = JSON.parse(json)
      unless data.is_a?(Hash) && data['translations'].is_a?(Array)
        raise Error,
              'The file is not a draft translations export.'
      end

      data
    rescue JSON::ParserError
      raise Error, 'The file is not valid JSON.'
    end

    # A new translation resource, unapproved, with the given attributes
    def self.create_resource(name:, language:, author_name: nil, description: nil, licence: nil)
      raise Error, 'A new resource needs a name.' if name.blank?
      raise Error, 'A new resource needs a language.' if language.blank?

      author = Author.find_or_create_by!(name: author_name.strip) if author_name.present?
      ResourceContent.transaction do
        resource = ResourceContent.new(
          name: name.strip,
          description: description.presence,
          sub_type: ResourceContent::SubType::Translation,
          resource_type: ResourceContent::ResourceType::Content,
          cardinality_type: ResourceContent::CardinalityType::OneVerse,
          language: language,
          language_name: language.name.downcase,
          author: author,
          author_name: author&.name,
          approved: false,
        )
        resource.save!(validate: false)
        ResourceLicence.create!(resource_content: resource, licence: licence) if licence
        resource
      end
    end

    def export(resource)
      drafts = Draft::Translation
        .where(resource_content_id: resource.id)
        .includes(:verse, :foot_notes)
        .order(:verse_id)
      footnotes = footnote_resource_of(resource)

      {
        format: FORMAT,
        version: VERSION,
        resource: {
          name: resource.name,
          language: { iso_code: resource.language&.iso_code, name: resource.language&.name },
          author: resource.author&.name || resource.author_name,
          description: resource.description,
          licence: resource.resource_licence&.licence&.name,
          footnotes: footnotes&.name,
        },
        records_count: drafts.size,
        translations: drafts.map { |draft| export_row(draft) },
      }
    end

    # Makes the drafts of `resource` from a parsed file. A draft the file has replaces the
    # resource's draft of that ayah, unless a user sent that one.
    def import(data, resource)
      rows = (data['translations'] || []).map { |row| normalize(row) }
      verses = Verse.where(verse_key: rows.pluck(:verse_key)).pluck(:verse_key, :id).to_h
      footnote_resource = rows.any? { |row| row[:notes].any? } ? footnote_resource_for(resource) : nil
      originals = ::Translation.where(resource_content_id: resource.id, verse_id: verses.values)
        .includes(:foot_notes).index_by(&:verse_id)
      result = Result.new(resource: resource, footnote_resource: footnote_resource, created: 0, updated: 0, skipped: 0)

      Draft::Translation.transaction do
        rows.each do |row|
          verse_id = verses[row[:verse_key]]
          next result.skipped += 1 unless verse_id

          created = write_draft(resource, footnote_resource, verse_id, originals[verse_id], row)
          created ? result.created += 1 : result.updated += 1
        end
      end

      resource.run_draft_import_hooks
      result
    end

    private

    def export_row(draft)
      notes = draft.foot_notes.sort_by(&:id).map do |note|
        { keys: [note.id, note.foot_note_id].compact, text: note.draft_text }
      end
      text, texts = number_markers(draft.draft_text.to_s, notes)

      {
        verse_key: draft.verse.verse_key,
        draft_text: text,
        need_review: draft.need_review,
        meta_data: (draft.meta_data || {}).except('removed-foot-note-ids'),
        foot_notes: texts,
      }
    end

    # Rewrites each footnote marker as a placeholder for the footnote's place in the list, in the
    # order the text uses them; footnotes the text does not mark keep their place at the end
    def number_markers(text, notes)
      ordered = []
      numbered = text.gsub(MARKER) do
        match = Regexp.last_match
        note = notes.find { |n| n[:keys].include?(match[:id].to_i) }
        next match[0] unless note

        ordered << note unless ordered.include?(note)
        %(<sup foot_note="#{format(PLACEHOLDER, ordered.index(note) + 1)}">#{match[:label]}</sup>)
      end
      [numbered, (ordered + (notes - ordered)).pluck(:text)]
    end

    def normalize(row)
      text = row['draft_text'].to_s
      notes = Array(row['foot_notes'])
      # first format: footnotes with ids, markers with ids
      text, notes = number_markers(text, notes.map { |n| first_format_note(n) }) if notes.first.is_a?(Hash)

      { verse_key: row['verse_key'], text: text, notes: notes.map(&:to_s), need_review: row['need_review'],
        meta_data: (row['meta_data'] || {}).except('removed-foot-note-ids'), }
    end

    def first_format_note(note)
      { keys: [note['id']].compact.map(&:to_i), text: note['draft_text'] }
    end

    # Returns true when the draft is new
    def write_draft(resource, footnote_resource, verse_id, original, row)
      live_notes = original ? original.foot_notes.sort_by(&:id) : []
      draft = Draft::Translation.where(resource_content_id: resource.id, verse_id: verse_id, user_id: nil)
        .first_or_initialize
      created = draft.new_record?
      Draft::FootNote.where(draft_translation_id: draft.id).delete_all unless created

      draft.assign_attributes(draft_attributes(original, live_notes, row))
      draft.save!(validate: false)

      text = write_footnotes(draft, footnote_resource, live_notes, row)
      draft.update_columns(draft_text: text, footnotes_count: row[:notes].size, text_matched: original&.text == text)
      created
    end

    def draft_attributes(original, live_notes, row)
      {
        translation: original,
        current_text: original&.text,
        current_footnotes_count: live_notes.size,
        draft_text: row[:text],
        imported: false,
        need_review: row[:need_review].nil? || row[:need_review],
        # live footnotes past the file's count, Draft::Translation#import! deletes them
        meta_data: row[:meta_data].merge('removed-foot-note-ids' => live_notes.drop(row[:notes].size).map(&:id)),
      }
    end

    # Makes the draft's footnotes and returns its text with each placeholder replaced: by the id of
    # the live footnote at the same place, which import! updates, or else by the new draft
    # footnote's id, which import! swaps for the id of the footnote it creates
    def write_footnotes(draft, footnote_resource, live_notes, row)
      row[:notes].each_with_index.reduce(draft.draft_text) do |text, (note, i)|
        live = live_notes[i]
        footnote = Draft::FootNote.create!(draft_translation: draft, resource_content: footnote_resource,
                                           draft_text: note, foot_note_id: live&.id,)
        text.gsub(/(["']?)#{format(PLACEHOLDER, i + 1)}\1/, (live&.id || footnote.id).to_s)
      end
    end

    def footnote_resource_of(resource)
      if (id = resource.meta_value('related-footnote-resource-id')).present?
        found = ResourceContent.find_by(id: id)
        return found if found
      end

      live = ::FootNote.joins(:translation).where(translations: { resource_content_id: resource.id })
        .group(:resource_content_id).count.max_by(&:last)&.first
      ResourceContent.find_by(id: live) if live
    end

    # The resource's footnote resource; a new one named after the resource when it has none
    def footnote_resource_for(resource)
      footnotes = footnote_resource_of(resource) || ResourceContent.new(
        name: "#{resource.name} footnotes",
        sub_type: ResourceContent::SubType::FootNote,
        resource_type: ResourceContent::ResourceType::Content,
        cardinality_type: ResourceContent::CardinalityType::OneVerse,
        language: resource.language,
        language_name: resource.language_name,
        author: resource.author,
        author_name: resource.author_name,
        approved: false,
      ).tap { |r| r.save!(validate: false) }

      if resource.meta_value('related-footnote-resource-id').to_s != footnotes.id.to_s
        meta = (resource.meta_data || {}).merge('related-footnote-resource-id' => footnotes.id)
        resource.update_column(:meta_data, meta)
      end
      footnotes
    end
  end
end
