# frozen_string_literal: true

# Says why a draft tafsir was left out when all drafts of a tafsir were approved.
#
# The drafts table has a row per ayah, and the rows of a group repeat the group's
# range and text. Approval imports the first row of a group and skips the others.
# Each skipped row gets the reason in its `comments`:
#
#   - same range as an imported draft: it is that group, so it is marked imported
#   - its ayah is in an imported group, but its own range is different: the ranges
#     overlap, so it stays not imported and is marked for review
#   - no text, or no ayah: stays not imported
#
#   skipped = Draft::TafsirSkippedDrafts.new(verses)   # verses: { id => Verse }
#   skipped.imported(draft)
#   skipped.skip(other_draft)
#   skipped.settle
module Draft
  class TafsirSkippedDrafts
    # Text this class wrote on an earlier approval, replaced on the next one
    OWN_NOTE = /(\A| \| )(Not imported: |Part of the group ).*\z/m

    Skipped = Struct.new(:id, :verse_id, :range, :blank, :comments, keyword_init: true)

    def initialize(verses)
      @verses = verses
      @by_range = {}
      @by_verse = {}
      @skipped = []
    end

    def imported(draft)
      range = range_of(draft)
      @by_range[range] ||= draft.id
      (range.first..range.last).each { |verse_id| @by_verse[verse_id] ||= [draft.id, range] }
    end

    def skip(draft)
      @skipped << Skipped.new(id: draft.id, verse_id: draft.verse_id, range: range_of(draft),
                              blank: draft.draft_text.blank?, comments: draft.comments,)
    end

    # Writes the reasons. Rows with the same outcome are updated together.
    def settle
      @skipped.group_by { |row| outcome(row) }.each do |attributes, rows|
        Draft::Tafsir.where(id: rows.map(&:id)).update_all(attributes)
      end
    end

    private

    def range_of(draft)
      [draft.start_verse_id || draft.verse_id, draft.end_verse_id || draft.verse_id]
    end

    def outcome(row)
      attributes = decide(row)
      kept = row.comments.to_s.sub(OWN_NOTE, '').presence
      attributes.merge(comments: [kept, attributes[:comments]].compact.join(' | '))
    end

    def decide(row)
      return { comments: 'Not imported: the draft has no text.' } if row.blank

      if (same = @by_range[row.range])
        return { imported: true,
                 comments: "Part of the group #{label(row.range)}, which was imported from draft #{same}.", }
      end

      covering_id, covering_range = @by_verse[row.verse_id]
      return { comments: 'Not imported: the ayah of this draft was not found.' } unless covering_id

      { need_review: true,
        comments: "Not imported: #{key(row.verse_id)} is in the group #{label(covering_range)} imported from " \
                  "draft #{covering_id}, and this draft has another range, #{label(row.range)}. " \
                  "The two ranges overlap: fix the range of one and approve this draft again.", }
    end

    def label(range)
      "#{key(range.first)} - #{key(range.last)}"
    end

    def key(verse_id)
      @verses[verse_id]&.verse_key || "ayah #{verse_id}"
    end
  end
end
