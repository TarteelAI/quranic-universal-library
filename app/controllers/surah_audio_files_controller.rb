# frozen_string_literal: true

class SurahAudioFilesController < CommunityController
  before_action :authenticate_user!, only: [:save_segments]
  before_action :authorize_access!, only: [:save_segments]
  before_action :init_presenter

  def builder_help
    render layout: false
  end

  def index
  end

  def show
    audio_files = Audio::ChapterAudioFile
      .includes(:chapter, audio_segments: { verse: :words })
      .where(
        {
          audio_recitation: @recitation.id,
          chapter_id: chapter_id,
        }.compact_blank,
      )

    @audio_file = audio_files.order("audio_segments.#{sort_key} #{sort_order}").first

    return unless @audio_file.nil?

    redirect_to surah_audio_files_path(recitation_id: @recitation.id), alert: 'Audio file not found'
  end

  def segment_builder
    @audio_file = load_audio_file

    return unless @audio_file.nil?

    redirect_to surah_audio_files_path(recitation_id: @recitation.id), alert: 'Audio file not found'
  end

  def segments
    @audio_file = load_audio_file
    return render(json: { segments: {} }) if @audio_file.nil?

    # the surah's ayahs in the recitation's numbering (P7.3): Kufi verses as before, numbered ayahs otherwise
    @verses = if @recitation.kufi_numbering?
                Verse.includes(:words).where(chapter_id: @audio_file.chapter_id).order('verses.id ASC')
              else
                @recitation.numbering_or_default.numbered_ayahs.where(chapter_id: @audio_file.chapter_id,
                                                                      counted: true,).in_order
              end
    @local_audio = local_audio_for(@audio_file)
  end

  def letter_segments
    @audio_file = load_audio_file
    return render(json: { letter_segments: {} }) if @audio_file.nil?

    from = params[:from].to_i
    to = params[:to].to_i
    keys = (from..to).map { |verse_number| "#{@audio_file.chapter_id}:#{verse_number}" }

    # Who may edit the timings sees every letter; anyone else those that may be served.
    letters = @audio_file.audio_segments.where(verse_key: keys).to_h do |segment|
      [segment.verse_key, @access ? segment.letter_segments || [] : Audio::LetterTimings.of(segment)]
    end

    render json: { letter_segments: letters }
  end

  def validate_segments
    @audio_file = load_audio_file
    return render(json: { issues: [] }) if @audio_file.nil?

    issues =
      if params[:segments].present?
        validate_posted_segments(@audio_file, params[:segments])
      else
        @recitation.validate_segments_data(audio_file: @audio_file)
      end

    render json: { issues: issues.map { |issue| serialize_issue(issue) } }
  end

  def save_segments # rubocop:disable Metrics/AbcSize, Metrics/MethodLength -- finds or makes the segment, then answers with it
    audio_file = load_audio_file
    return render(json: { error: 'Audio file not found' }, status: :not_found) if audio_file.nil?

    key = params[:verse_key].to_s.strip
    segment = audio_file.audio_segments.where(
      audio_recitation: @recitation,
      verse_key: key,
    ).first_or_initialize

    unless @recitation.segment_locked?
      if segment.new_record?
        # the key is in the recitation's numbering (P7.3); for Kufi this is the verse itself
        ayah = @recitation.ayah_for_key(key)
        ayah ? segment.set_ayah(ayah) : segment.verse = Verse.find_by(verse_key: key)
        segment.save
      end

      if params['segments'].present?
        segment.set_segments!(params['segments'], current_user)
      else
        segment.update_time_and_offset_segments(
          params[:from],
          params[:to],
          key,
        )
      end
    end

    render json: {
      segments: {
        params[:verse_key] => {
          timestamp_from: segment.timestamp_from,
          timestamp_to: segment.timestamp_to,
          segments: segment.segments,
          words: segment.verse.words.map(&:text_digital_khatt),
        },
      },
    }
  end

  protected

  def validate_posted_segments(audio_file, posted) # rubocop:disable Metrics/AbcSize -- one line per field
    chapter = audio_file.chapter
    verses_by_number = Verse.where(chapter_id: chapter.id).index_by(&:verse_number)
    kufi = @recitation.kufi_numbering?

    segments = posted.to_unsafe_h.map do |verse_key, data|
      verse_number = verse_key.to_s.split(':').last.to_i
      # words_count below reads either
      verse = kufi ? verses_by_number[verse_number] : @recitation.ayah_for_key(verse_key)

      Audio::SegmentValidator::SegmentData.new(
        verse_key: verse_key.to_s,
        chapter_id: chapter.id,
        verse_number: verse_number,
        timestamp_from: cast_ms(data['timestamp_from']),
        timestamp_to: cast_ms(data['timestamp_to']),
        words_count: verse&.words_count.to_i,
        word_segments: cast_word_segments(data['segments']),
        audio_file_id: audio_file.id,
        audio_duration_ms: audio_file.duration_ms,
      )
    end

    Audio::SegmentValidator.new(
      segments,
      expected_verses_count: @recitation.expected_ayahs_count(chapter),
      ignore: Audio::SegmentValidator::NOISY_CATEGORIES,
    ).validate
  end

  def serialize_issue(issue)
    verse_number = issue[:key] ? issue[:key].to_s.split(':').last.to_i : nil
    issue.merge(verse: verse_number)
  end

  def cast_ms(value)
    return nil if value.nil? || value == ''

    Integer(value)
  rescue ArgumentError, TypeError
    value.to_i
  end

  def cast_word_segments(segments)
    return [] if segments.blank?

    Array(segments).map do |word_segment|
      word_segment = word_segment.values if word_segment.respond_to?(:values)
      [word_segment[0], cast_ms(word_segment[1]), cast_ms(word_segment[2])]
    end
  end

  def sort_key
    sort_by = params[:sort_key].presence || 'chapter_id'

    if ['chapter_id', 'verse_id'].include?(sort_by)
      sort_by
    else
      'chapter_id'
    end
  end

  # Audio hub's fixed file on disk, opened instead of the published one (development only).
  LOCAL_AUDIO_KINDS = { 'mp3' => 'Fixed MP3 on disk', 'edited' => 'Edited file on disk' }.freeze

  def local_audio_for(audio_file)
    return nil unless local_audio_access?

    files = AudioHub::SurahFiles.new(recitation_id: audio_file.audio_recitation_id, chapter_id: audio_file.chapter_id)
    kind, label = LOCAL_AUDIO_KINDS.find { |k, _| files.local_path(k) }
    return nil unless kind

    version = File.mtime(files.local_path(kind)).to_i
    {
      url: audio_hub_surah_file_path(audio_file.audio_recitation_id, audio_file.chapter_id, kind, v: version),
      kind: kind, label: label,
    }
  end

  def local_audio_access?
    Rails.env.development? && Rails.application.config.x.qul_scripts_available
  end

  def load_audio_file
    Audio::ChapterAudioFile
      .includes(:chapter)
      .where({ audio_recitation: @recitation.id, chapter_id: chapter_id }.compact_blank)
      .order(:chapter_id)
      .first
  end

  def chapter_id
    raw_chapter_id =
      if params[:verse_key].present?
        params[:verse_key].to_s.split(':').first
      else
        # params[:id] is the recitation id on these routes, not a chapter. Leaving
        # it nil lets the queries fall back to the recitation's first surah.
        params[:chapter_id].presence
      end

    return nil if raw_chapter_id.blank?

    Integer(raw_chapter_id.to_s.strip)
  rescue ArgumentError, TypeError
    nil
  end

  def load_resource_access
    recitation_id = params[:recitation_id] || params[:id] || 7
    @recitation = Audio::Recitation.find(recitation_id)
    @resource = @recitation.get_resource_content
    @access = can_manage?(@resource)
  end

  def init_presenter
    @presenter = SurahAudioFilesPresenter.new(self)
  end
end
