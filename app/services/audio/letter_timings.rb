# frozen_string_literal: true

module Audio
  # The letter timings of a recitation (Audio::Segment#letter_segments) that QUL may serve: the one place
  # the catalog, the previews and the exporter ask. They are [word, letter, start ms, end ms] in the
  # surah's file, a layer of their own beside the word timings, and can disagree with them.
  module LetterTimings
    # Ids of the Audio::Recitation rows on licence hold: the terms of the source their letter timings come
    # from are not confirmed yet. Until they are, these recitations count as word timed and their letters
    # are not shown, counted or exported. Take an id out once its licence is confirmed.
    LICENCE_HOLD = [65, 174].freeze

    # Audio::Recitation id => the surahs whose letters do not match the audio (off by minutes). Their word
    # timings are right, so those are used there. Take a surah out once its letters are timed again.
    MISTIMED_SURAHS = { 164 => [62] }.freeze

    PRESENT = "jsonb_typeof(letter_segments) = 'array' AND letter_segments <> '[]'::jsonb"

    # Missing ayahs and surahs the coverage names; more than these are only counted.
    NAMED_GAPS = 3

    # How many of the Quran's ayahs have letter timings, and what is missing where that is little.
    Coverage = Data.define(:timed, :total, :missing) do
      def to_s
        text = "#{timed.to_fs(:delimited)} of #{total.to_fs(:delimited)} ayahs"
        missing.any? ? "#{text}, all but #{missing.to_sentence}" : text
      end
    end

    module_function

    def available?(recitation_id, chapter_id)
      LICENCE_HOLD.exclude?(recitation_id) && MISTIMED_SURAHS.fetch(recitation_id, []).exclude?(chapter_id)
    end

    # The segments of a recitation with letter timings that may be served.
    def segments(recitation_id)
      return Segment.none if LICENCE_HOLD.include?(recitation_id)

      Segment.where(audio_recitation_id: recitation_id).where(PRESENT)
        .where.not(chapter_id: MISTIMED_SURAHS.fetch(recitation_id, []))
    end

    # The letters of one segment as [word, letter, from, to]; none where they may not be served.
    def of(segment)
      available?(segment.audio_recitation_id, segment.chapter_id) ? segment.get_letter_segments : []
    end

    # The coverage of a recitation, or nil when it has no letter timings.
    def coverage(recitation_id)
      timed = segments(recitation_id)
      missing = Verse.where.not(id: timed.select(:verse_id)).reorder(:id).pluck(:chapter_id, :verse_key)
      total = Verse.count
      return if missing.size == total

      Coverage.new(timed: total - missing.size, total:, missing: gaps(missing))
    end

    # ["1:1", "Surah 62"], or nothing when they are too many to name.
    def gaps(missing)
      lengths = Chapter.where(id: missing.map(&:first)).pluck(:id, :verses_count).to_h
      gaps = missing.group_by(&:first).flat_map do |chapter, ayahs|
        ayahs.size == lengths[chapter] ? ["Surah #{chapter}"] : ayahs.map(&:last)
      end
      gaps.size > NAMED_GAPS ? [] : gaps
    end
    private_class_method :gaps

    # An ayah's letters in the short form a preview sends (a surah has thousands), which
    # app/frontend/lib/letters.ts reads back: one list for each run of letters of a word, [word, start,
    # letter, length, letter, length, …], each letter starting where the one before it ends. Letters
    # that share their time are joined with "|". An empty letter moves the clock: a gap, or with a negative
    # length a step back.
    def pack(letters) # rubocop:disable Metrics/AbcSize -- one pass over the runs of letters
      letters.reject { |row| row[1].blank? }.chunk_while { |a, b| a[0] == b[0] }.map do |run|
        clock = run.first[2]
        run.chunk_while { |a, b| a[2, 2] == b[2, 2] }.each_with_object([run.first[0], clock]) do |same, packed|
          _, _, from, to = same.first
          packed.push('', from - clock) unless from == clock
          packed.push(same.map(&:second).join('|'), to - from)
          clock = to
        end
      end
    end
  end
end
