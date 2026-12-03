module V1
  module Audio
    class RecitationPresenter < ApiPresenter
      def ayah_recitations
        ::Recitation
          .approved
          .includes(:recitation_style, :qirat_type)
      end

      def surah_recitations
        ::Audio::Recitation
          .approved
          .includes(:recitation_style, :qirat_type)
      end

      def surah_recitation
        surah_recitations.find(params[:id])
      end

      def ayah_recitation
        ayah_recitations.find(params[:id])
      end

      def audio_format
        format = params[:audio_format].to_s.strip.downcase
        # `format` is a comma-separated list such as "mp3,opus". Matching against
        # the raw string accepted any substring ("p3", "3"), which built broken URLs.
        available = surah_recitation.format.to_s.downcase.split(',').map(&:strip).reject(&:empty?)

        if available.include?(format)
          format
        else
          'mp3'
        end
      end

      def wav_manifest
        manifest = {}
        chapter_audio_files = ::Audio::ChapterAudioFile
                                .where(audio_recitation_id: params[:id])
                                .order('chapter_id ASC')

        chapter_audio_files.each do |audio_file|
          chapter_id = audio_file.chapter_id
          parts = audio_file.meta_value('wav_parts') || []
          manifest[chapter_id] = parts
        end

        manifest
      end
    end
  end
end