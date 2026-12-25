module V1
  module Audio
    class SegmentPresenter < ApiPresenter
      def surah_audio
        @surah_audio ||= ::Audio::ChapterAudioFile.where(
          audio_recitation_id: recitation_id,
          chapter_id: chapter_id
        ).first || missing_surah_audio
      end

      def ayah_segments
        range = [
          params[:from].to_i,
          (params[:to] || params[:from].to_i + per_page).to_i
        ] if lookahead.selects?(:from)

        segments = finder.ayah_segments(
          recitation: recitation_id,
          chapter: chapter_id,
          ayah_range: range
        )

        @pagination = finder.pagination
        # Like surah_segments, answer 404 when the recitation has no audio for this
        # chapter. This used to answer 200 with no segments and a total_count.
        missing_ayah_audio if segments.load.empty? && !ayah_audio_files?
        segments
      end

      def surah_segments
        range = [
          params[:from].to_i,
          (params[:to] || params[:from].to_i + per_page).to_i
        ] if lookahead.selects?(:from)

        segments = finder.surah_segments(
          recitation: recitation_id,
          chapter: chapter_id,
          ayah_range: range
        )

        @pagination = finder.pagination
        segments
      end

      # The loaded ayahs as [[segment, passes], ...] (see Audio::Segment#recitation_passes).
      def surah_segment_passes
        @surah_segment_passes ||= ::Audio::Segment.with_passes(surah_segments)
      end

      # Every pass in recitation order: [[verse_key, pass, time_from, time_to], ...].
      # pass 0 is the ayah's `segments`, pass N is `repeats[N - 1]`.
      def surah_timeline
        ::Audio::Segment.passes_in_recitation_order(surah_segment_passes).map do |segment, pass|
          [segment.verse_key, pass[:pass], pass[:time_from], pass[:time_to]]
        end
      end

      protected

      def finder
        @finder ||= ::V1::SegmentFinder.new(
          current_page: current_page,
          per_page: per_page
        )
      end

      def per_page
        items = params[:per_page].to_i.abs
        items = 10 if items.zero?
        [items, 286].min
      end

      def recitation_id
        params[:recitation_id]
      end

      def chapter_id
        return @chapter_id if defined?(@chapter_id)

        value = params[:chapter] || params[:surah]
        number = value.to_i
        invalid_chapter(value.presence || 'Missing') unless (1..114).cover?(number)

        @chapter_id = number
      end

      def missing_surah_audio
        raise ::Api::RecordNotFound.new(
          "No surah audio file found for recitation #{recitation_id} and chapter #{chapter_id}."
        )
      end

      def ayah_audio_files?
        ::AudioFile.where(recitation_id: recitation_id, chapter_id: chapter_id).exists?
      end

      def missing_ayah_audio
        raise ::Api::RecordNotFound.new(
          "No ayah audio files found for recitation #{recitation_id} and chapter #{chapter_id}."
        )
      end
    end
  end
end
