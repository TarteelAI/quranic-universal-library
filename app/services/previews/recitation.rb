# frozen_string_literal: true

module Previews
  # A recitation: the audio of one surah (`?surah=`), the text of its ayahs and the times of each
  # ayah and word.
  #
  # A surah-by-surah recitation has one file for the surah. Where it has segment data, each ayah
  # carries its start and end time in that file, and its words theirs, so the player can show what
  # is being recited; without segments there are no times. An ayah-by-ayah recitation has one file
  # per ayah, played one after the other, so the playing file names the ayah.
  #
  # The text is the Hafs text, so it is only shown with a recording that is not known to be in
  # another riwayah (`hafs`, RecordingRiwayah); the ayahs of the others are the ones the recording itself times.
  class Recitation
    # `timing` is the level of this surah's times ('letter', 'word', 'ayah' or 'none'); `durations` the length of
    # each track in milliseconds (nil when unknown); `font` draws the words.
    Preview = Data.define(:granularity, :highlights, :timing, :hafs, :riwayah, :surah, :surahs, :tracks, :durations,
                          :font, :ayahs,) do
      def serializer = RecitationResource
    end
    # `track` indexes the preview's tracks; `from` and `to` are milliseconds into that track
    # (nil when unknown; `to` nil means the end of the track). `words` are the ayah's words in
    # order, `marker` its end sign, and `times` the recited words as [word number, from, to]: a
    # repeated word has a time for each time it is recited. `letters` are the recited letters with their
    # own times (Audio::LetterTimings.pack).
    Ayah = Data.define(:key, :number, :text, :track, :from, :to, :words, :marker, :times, :letters)

    # The section editors file recordings of the other riwayat under, also before their riwayah is linked.
    NON_HAFS_SECTION = 'Non-Hafs Recitations'
    FONT = 'qpc-hafs'

    def initialize(resource, query, fonts: Previews.font_resolver)
      @resource = resource
      @content = resource.resource_content
      @query = query
      @fonts = fonts
    end

    def call
      @surahs = Previews.surahs
      @surah = Previews.surah(@query, @surahs)
      @content&.one_ayah? ? by_ayah : by_surah
    end

    private

    def by_surah # rubocop:disable Metrics/AbcSize -- the file, its segments and their ayahs
      recitation = ::Audio::Recitation.find_by(resource_content_id: @content&.id)
      file = recitation && ::Audio::ChapterAudioFile.where(audio_recitation_id: recitation.id,
                                                           chapter_id: @surah.number,)
        .where.not(audio_url: [nil, '']).order(:id).first
      return missing unless file

      @riwayah = RecordingRiwayah.of(recitation, @resource)
      times = ::Audio::Segment.where(audio_recitation_id: recitation.id, chapter_id: @surah.number)
        .where.not(timestamp_from: nil)
        .select(:id, :audio_recitation_id, :chapter_id, :verse_number, :timestamp_from, :timestamp_to, :segments,
                *(:letter_segments if letters?(recitation)),).index_by(&:verse_number)
      ayahs = verses(times.keys).map do |verse|
        segment = times[verse[:number]]
        ayah(verse, track: 0, from: segment&.timestamp_from, to: segment&.timestamp_to, segments: segment&.segments,
                    letters: segment && letters?(recitation) ? ::Audio::LetterTimings.of(segment) : [],)
      end
      preview('surah', highlights: times.any?, tracks: [file.audio_url],
                       durations: [milliseconds(file)], ayahs:,)
    end

    # The letters are those of the Hafs words, so they go only where those do.
    def letters?(recitation)
      @riwayah.hafs && ::Audio::LetterTimings.available?(recitation.id, @surah.number)
    end

    def by_ayah # rubocop:disable Metrics -- the files, then an ayah for each
      recitation = ::Recitation.find_by(resource_content_id: @content&.id)
      files = recitation ? AudioFile.where(recitation_id: recitation.id, chapter_id: @surah.number).to_a : []
      files = files.select { |file| file.url.present? || file[:audio_url].present? }.index_by(&:verse_number)
      return missing if files.empty?

      @riwayah = RecordingRiwayah.of(recitation, @resource)
      tracks = []
      ayahs = verses(files.keys).map do |verse|
        file = files[verse[:number]]
        tracks << file if file
        ayah(verse, track: file && (tracks.size - 1), from: file && 0, to: nil, segments: file&.segments)
      end
      preview('ayah', highlights: true, tracks: tracks.map(&:audio_url),
                      durations: tracks.map { |file| ayah_milliseconds(file) }, ayahs:,)
    end

    # The surah's ayahs with their Hafs text and words; for another riwayah only the numbers its own
    # files or segments have.
    def verses(numbers) # rubocop:disable Metrics/AbcSize -- two queries and how they join
      return numbers.sort.map { |number| { key: "#{@surah.number}:#{number}", number: } } unless @riwayah.hafs

      words = ::Word.joins(:verse).where(verses: { chapter_id: @surah.number }).reorder(:verse_id, :position)
        .pluck('verses.verse_number', :char_type_name, :text_qpc_hafs).group_by(&:first)
      Verse.where(chapter_id: @surah.number).order(:verse_number).pluck(:verse_key, :verse_number, :text_uthmani)
        .map do |key, number, text|
        marker, spoken = words.fetch(number, []).partition { |_, type, _| type == 'end' }
        { key:, number:, text:, words: spoken.map(&:last), marker: marker.first&.last }
      end
    end

    def ayah(verse, track:, from:, to:, segments:, letters: [])
      times = Ayahs::RecitationAudio.word_times(segments).map { |word| [word.position, word.from, word.to] }
      Ayah.new(text: nil, words: [], marker: nil, track:, from:, to:, times:,
               letters: ::Audio::LetterTimings.pack(letters), **verse,)
    end

    def milliseconds(file)
      file.duration_ms.presence || file.duration&.then { |seconds| (seconds * 1000).round }
    end

    # Some ayah files have no length recorded: the end of the last word is close to it.
    def ayah_milliseconds(file)
      milliseconds(file) || Ayahs::RecitationAudio.word_times(file.segments).map(&:to).max
    end

    def preview(granularity, ayahs:, highlights:, **)
      timing = if ayahs.any? { |ayah| ayah.letters.any? } then 'letter'
               elsif ayahs.any? { |ayah| ayah.times.any? } then 'word'
               elsif granularity == 'surah' && highlights then 'ayah'
               else 'none'
               end
      Preview.new(granularity:, highlights:, timing:, hafs: @riwayah.hafs, riwayah: @riwayah.name, ayahs:,
                  surah: @surah, surahs: @surahs, font: @fonts.named(FONT), **,)
    end

    def missing
      Unavailable.new(reason: "This recitation has no audio for Surah #{@surah.name} yet.")
    end
  end
end
