# frozen_string_literal: true

module Ayahs
  # The audio of one ayah in one recitation: its own file, or its stretch of the surah file, with
  # the word times. `ayah_words` are the ayah's words (and end marker) by position, which is what
  # segment rows name; `words` are the times, where a repeated word appears more than once. The words
  # are the Hafs ones, so a recording in another riwayah (`hafs` false) has neither.
  class RecitationAudio
    Clip = Data.define(:granularity, :url, :from, :to, :hafs, :riwayah, :words, :ayah_words)
    WordTime = Data.define(:position, :from, :to)
    AyahWord = Data.define(:position, :text)

    def initialize(verse)
      @verse = verse
    end

    def clip(content)
      content.one_ayah? ? by_ayah(content) : by_surah(content)
    end

    # Word times in milliseconds into the file. Rows come as [word, from, to], [word, from, to,
    # { "waqaf" => true }] or, in older ayah files, [index, word, from, to], sometimes with the
    # numbers as strings. Rows without times, or that end before they start, are dropped.
    def self.word_times(segments)
      Array(segments).filter_map do |row|
        next unless row.is_a?(Array)

        values = row.size >= 4 && number(row[3]) ? row[1, 3] : row[0, 3]
        position, from, to = values.map { |value| number(value) }
        next unless position && from && to && to >= from

        WordTime.new(position:, from:, to:)
      end
    end

    def self.number(value)
      case value
      when Numeric, /\A\d+(\.\d+)?\z/ then value.to_i
      end
    end
    private_class_method :number

    delegate :word_times, to: :class

    def ayah_words
      ::Word.where(verse_id: @verse.id).reorder(:position).pluck(:position, :text_qpc_hafs, :text_uthmani)
        .map { |position, hafs, uthmani| AyahWord.new(position:, text: hafs.presence || uthmani.to_s) }
    end

    private

    def by_ayah(content)
      recitation = ::Recitation.find_by(resource_content_id: content.id)
      file = recitation && AudioFile.find_by(recitation_id: recitation.id, verse_id: @verse.id)
      # AudioFile#audio_url builds the URL from `url` when the column is blank, and raises when both are.
      return if file.nil? || (file[:audio_url].blank? && file.url.blank?)

      Clip.new(granularity: 'ayah', url: file.audio_url, from: nil, to: nil,
               **words(recitation, file.get_segments),)
    end

    def by_surah(content)
      recitation = ::Audio::Recitation.find_by(resource_content_id: content.id)
      file = recitation && chapter_file(recitation)
      return unless file

      # The times of the file that plays (a few surahs have more than one file per recitation).
      segment = ::Audio::Segment.find_by(audio_file_id: file.id, verse_number: @verse.verse_number)
      Clip.new(granularity: 'surah', url: file.audio_url, from: segment&.timestamp_from,
               to: segment&.timestamp_to, **words(recitation, segment&.get_segments),)
    end

    def words(recitation, segments)
      resource = DownloadableResource.find_by(resource_content_id: recitation.resource_content_id)
      riwayah = Previews::RecordingRiwayah.of(recitation, resource)
      texts = riwayah.hafs ? { words: word_times(segments), ayah_words: } : { words: [], ayah_words: [] }
      { hafs: riwayah.hafs, riwayah: riwayah.name, **texts }
    end

    def chapter_file(recitation)
      ::Audio::ChapterAudioFile.where(audio_recitation_id: recitation.id, chapter_id: @verse.chapter_id)
        .where.not(audio_url: [nil, '']).order(:id).first
    end
  end
end
