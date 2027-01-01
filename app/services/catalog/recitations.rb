# frozen_string_literal: true

module Catalog
  # What the content database knows of each recitation resource, by content row id, for the computed
  # catalog fields (Catalog::Derived): its reciter, style and riwayah, its timing level, which
  # recording it is and its Arabic names. A link an editor has not made (a reciter, a style, a
  # riwayah) stays nil and is never guessed: a blank riwayah is not Hafs.
  class Recitations
    # `reciter` is [id, name]; `style` and `riwayah` are their names. `recording` is the same for two
    # resources that hold one recording as surah files and as ayah files (see #recording), and `clips` says
    # that this one holds ayah files. `hafs_name` is what the rows call Hafs.
    Facts = Data.define(:reciter, :style, :riwayah, :timing, :recording, :arabic_names, :hafs_name, :clips) do
      def initialize(hafs_name: HafsRiwayah::LEGACY_NAME, clips: false, **) = super

      # The riwayah, when it is known to be another than Hafs.
      def other_riwayah = (riwayah unless riwayah == hafs_name)
    end

    # The ayah whose segments stand for a recitation's: 1:2, which every numbering has. It is the
    # anchor verse of the row, so a riwayah that numbers it 1:1 is found too. Several recitations with
    # letter timings have none for 1:1.
    SAMPLE_VERSE_ID = 2

    # Field => the table whose rows name it.
    NAMED = { reciter: Reciter, style: RecitationStyle, riwayah: Riwayah }.freeze
    AYAH = ::Recitation
    SURAH = ::Audio::Recitation
    NO_TIMING = 'none'
    LINKS = [:reciter_id, :style_id, :riwayah_id].freeze

    # Field => { id => name } of every reciter, style and riwayah, and as `hafs` of the riwayah with the
    # slug of Hafs, in one query.
    def self.names
      tables = NAMED.transform_values(&:all).merge(hafs: Riwayah.where(slug: HafsRiwayah::SLUG))
      sql = tables.map { |field, rows| rows.select("'#{field}', id, name").to_sql }.join(' UNION ALL ')
      rows = QulQuranRecord.connection.select_rows(sql).group_by(&:first)
      tables.to_h { |field, _| [field, rows.fetch(field.to_s, []).to_h { |_, id, name| [id.to_i, name] }] }
    end

    # [content id => Facts] for the content rows `content_ids`, in a fixed number of queries.
    def self.call(content_ids)
      new(content_ids).call
    end

    # Resource id of a recitation in ayah files => the id of the gapless resource of its recording, for
    # the `published` resources. Only a `current` gapless one counts: an older one takes no clips.
    def self.clips(published, current, facts) # rubocop:disable Metrics/AbcSize -- the two sides, then how they join
      of = ->(resource) { facts[resource.resource_content_id] }
      gapless = current.select { |resource| of[resource] && !of[resource].clips }
        .index_by { |resource| of[resource].recording }
      published.select { |resource| of[resource]&.clips }
        .to_h { |resource| [resource.id, gapless[of[resource].recording]&.id] }.compact
    end

    def initialize(content_ids)
      @content_ids = content_ids.compact
    end

    def call # rubocop:disable Metrics/AbcSize -- the rows, then a pass for the names they share
      return {} if @content_ids.empty?

      @names = self.class.names
      @hafs_name = HafsRiwayah.row_name(@names[:hafs].values.first)
      @timings = timings
      surahs = surah_rows
      rows = surahs + ayah_rows(surahs)
      arabic = rows.group_by { |row| row[:reciter_id] }.except(nil)
        .transform_values { |same| same.filter_map { |row| row[:arabic_name] }.uniq }
      rows.to_h { |row| [row[:content_id], facts(row, arabic.fetch(row[:reciter_id], []))] }
    end

    private

    def facts(row, reciter_names) # rubocop:disable Metrics/AbcSize -- one line per fact
      reciter = @names[:reciter][row[:reciter_id]].presence
      Facts.new(
        reciter: reciter && [row[:reciter_id], reciter.strip],
        style: @names[:style][row[:style_id]].presence, riwayah: @names[:riwayah][row[:riwayah_id]]&.strip.presence,
        timing: @timings.fetch(row[:source], NO_TIMING), recording: row[:recording],
        clips: row[:source].first == 'ayah',
        arabic_names: [row[:arabic_name], *reciter_names].compact_blank.uniq, hafs_name: @hafs_name,
      )
    end

    def surah_rows
      SURAH.where(resource_content_id: @content_ids).order(:id)
        .pluck(:id, :resource_content_id, :reciter_id, :recitation_style_id, :riwayah_id, :arabic_name)
        .map do |id, content_id, *links, arabic_name|
          { source: ['surah', id], recording: "surah-#{id}", content_id:, arabic_name:, **LINKS.zip(links).to_h }
        end
    end

    def ayah_rows(surahs)
      AYAH.where(resource_content_id: @content_ids).order(:id)
        .pluck(:id, :resource_content_id, :reciter_id, :recitation_style_id, :riwayah_id, :gapless_recitation_id)
        .map do |id, content_id, *links, gapless_id|
          links = LINKS.zip(links).to_h
          recording = gapless_id ? "surah-#{gapless_id}" : gapless_recording(links, surahs) || "ayah-#{id}"
          { source: ['ayah', id], recording:, content_id:, arabic_name: nil, **links }
        end
    end

    # The surah recording that ayah files without a link (`gapless_recitation_id`) belong to: the only one of
    # the same reciter and style, unless the two are known to be in different riwayat. A name is never
    # compared, and where the reciter has several in that style, none is picked.
    def gapless_recording(links, surahs)
      return if links.values_at(:reciter_id, :style_id).any?(&:nil?)

      same = surahs.select { |row| row.values_at(:reciter_id, :style_id) == links.values_at(:reciter_id, :style_id) }
      same.first[:recording] if same.one? && [same.first[:riwayah_id], links[:riwayah_id]].compact.uniq.size < 2
    end

    # [kind, recitation id] => 'letter', 'word', 'ayah' or 'none', from the sample ayah of every
    # recitation, in one grouped query over an index. Letter rows that may be served
    # (Audio::LetterTimings) make it letter level, and word rows word level; an ayah's own start and end
    # in the surah file make it ayah level. An ayah file times its ayah only when it has word rows: its
    # file says nothing about when a word starts.
    def timings
      QulQuranRecord.connection.select_rows(<<~SQL.squish).to_h { |kind, id, level| [[kind, id.to_i], level] }
        SELECT kind, recitation_id,
          CASE WHEN bool_or(letters AND words) THEN 'letter' WHEN bool_or(words) THEN 'word'
            WHEN bool_or(timed) THEN 'ayah' ELSE 'none' END
        FROM (
          SELECT 'surah' AS kind, audio_recitation_id AS recitation_id, #{letters_sql} AS letters,
            #{words_sql} AS words, timestamp_to > timestamp_from AS timed
          FROM #{::Audio::Segment.quoted_table_name} WHERE verse_id = #{SAMPLE_VERSE_ID}
          UNION ALL
          SELECT 'ayah', recitation_id, false, #{words_sql}, false
          FROM #{AudioFile.quoted_table_name} WHERE verse_id = #{SAMPLE_VERSE_ID}
        ) AS sample
        GROUP BY kind, recitation_id
      SQL
    end

    def letters_sql
      # ALL of an array, since NOT IN () is no SQL once nothing is on hold.
      "(audio_recitation_id <> ALL ('{#{::Audio::LetterTimings::LICENCE_HOLD.join(',')}}') " \
        "AND #{::Audio::LetterTimings::PRESENT})"
    end

    def words_sql
      "(jsonb_typeof(segments) = 'array' AND segments <> '[]'::jsonb)"
    end
  end
end
