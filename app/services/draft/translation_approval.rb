# frozen_string_literal: true

module Draft
  # What approving a draft translation would change. A draft whose text and footnotes are
  # exactly the live translation's is approved without writing the live row, so the row keeps
  # its timestamps and no version of it is made.
  module TranslationApproval
    module_function

    def same_text?(draft_text, live_text)
      !live_text.nil? && draft_text.to_s.strip == live_text.to_s.strip
    end

    # live_footnotes: { footnote id => text } of the live footnotes the draft's footnotes name
    def unchanged?(draft, live_text, live_footnotes)
      return false unless same_text?(draft.draft_text, live_text)
      return false if Array(draft.meta_value('removed-foot-note-ids')).any?

      draft.foot_notes.all? do |footnote|
        footnote.foot_note_id && same_text?(footnote.draft_text, live_footnotes[footnote.foot_note_id])
      end
    end
  end
end
