# Usage
# s = Exporter::DownloadableResources.new
# s.export_all # This will export all the resources
# s.export_surah_info # export surah info
# s.export_mutashabihat (resource_content: ResourceContent.find(941))

require 'zip'

module Exporter
  class DownloadableResources
    def export_all
      FileUtils.rmdir("tmp/export")

      export_surah_info
      export_tafsirs
      export_ayah_translations
      export_ayah_transliteration
      export_word_transliteration
      export_word_translations
      export_quran_topics
      export_ayah_themes
      export_surah_recitation
      export_ayah_recitation
      export_wbw_recitation
      export_wbw_quran_script
      export_ayah_quran_script
      export_verse_qirat_script
      export_wbw_qirat_script
      export_quran_metadata
      export_mushaf_layouts
      export_similar_ayah
      export_mutashabihat
      export_quranic_morphology_data
      export_fonts
      export_riwayah_text
      export_ayah_numbering_map
    end

    # The quran-text edition of each row-backed script (P7.4): ayah by ayah
    # in the riwayah's numbering and word by word by shared number, JSON and
    # SQLite, each archive with a README (licence from the script row).
    # Published only when the script is enabled; the resource content is the
    # script's own quran-script row, created on first export.
    def export_riwayah_text(script: nil)
      base_path = 'tmp/export/riwayah_text'
      FileUtils.mkdir_p(base_path)
      scripts = script ? [script] : Script.row_backed.includes(:riwayah).order(:id).to_a

      scripts.each do |s|
        content = riwayah_text_resource_content(s)
        exporter = Exporter::ExportRiwayahText.new(script: s, base_path: base_path)

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'riwayah-text',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize
        downloadable_resource.name ||= "#{s.name} (#{s.riwayah&.name})"
        downloadable_resource.slug ||= "#{s.slug}-text"
        downloadable_resource.info ||= "#{s.riwayah&.name} reading, #{s.source_package}. #{s.licence}"
        downloadable_resource.published = s.enabled
        downloadable_resource = set_tags(downloadable_resource, ['Quran text', s.riwayah&.name, s.font_family].compact)

        Exporter::ExportRiwayahText::LEVELS.each do |level|
          Exporter::ExportRiwayahText::FORMATS.each do |format|
            dir = exporter.export(level, format)
            create_download_file(downloadable_resource, dir, "#{level}-#{format}", "#{s.slug}-#{level}.#{format}")
          end
        end
        downloadable_resource.update_columns(published: s.enabled)
      end
    end

    # The ayah numbering map (P7.4): JSON and CSV, one resource.
    def export_ayah_numbering_map
      base_path = 'tmp/export/ayah_numbering'
      FileUtils.mkdir_p(base_path)
      content = ResourceContent.find_or_initialize_by(slug: 'ayah-numbering-map')
      if content.new_record?
        content.assign_attributes(name: 'Ayah numbering map', sub_type: ResourceContent::SubType::MetaData, cardinality_type: ResourceContent::CardinalityType::OneVerse,
                                  resource_type: 'AyahNumbering', approved: true, meta_data: { 'source' => 'quran-text ayah-map / ayah_mappings' })
        content.save!(validate: false)
      end
      exporter = Exporter::ExportAyahNumberingMap.new(base_path: base_path)
      downloadable_resource = DownloadableResource.where(resource_content: content, resource_type: 'ayah-numbering', cardinality_type: ResourceContent::CardinalityType::OneVerse).first_or_initialize
      downloadable_resource.name ||= 'Ayah numbering map (all riwayat)'
      downloadable_resource.slug ||= 'ayah-numbering-map'
      downloadable_resource.info ||= "Every Kufi verse mapped to its ayah in #{exporter.numberings.map(&:slug).join(', ')}. CC BY 4.0 (quran-text, qiraat-ayah-map)."
      downloadable_resource = set_tags(downloadable_resource, ['Quran metadata', 'Ayah numbering'])
      %w[json csv].each do |format|
        dir = exporter.export(format)
        create_download_file(downloadable_resource, dir, format, "ayah-numbering-map.#{format}")
      end
    end

    def export_fonts(resource_content: nil)
      base_path = "tmp/export/fonts"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.fonts.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        exporter = Exporter::ExportFont.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'font',
          cardinality_type: content.cardinality_type
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug

        tags = [content.meta_value('tags').to_s]
        downloadable_resource = set_tags(downloadable_resource, tags)

        if content.meta_value('ttf').present?
          ttf = exporter.export_ttf
          create_download_file(downloadable_resource, ttf, 'ttf')
        end

        if content.meta_value('otf').present?
          otf = exporter.export_otf
          create_download_file(downloadable_resource, otf, 'otf')
        end

        if content.meta_value('woff').present?
          woff = exporter.export_woff
          create_download_file(downloadable_resource, woff, 'woff')
        end

        if content.meta_value('woff2').present?
          woff2 = exporter.export_woff2
          create_download_file(downloadable_resource, woff2, 'woff2')
        end

        if content.meta_value('svg').present?
          svg = exporter.export_svg
          create_download_file(downloadable_resource, svg, 'svg')
        end

        if ligature_file = exporter.export_ligatures
          create_download_file(downloadable_resource, ligature_file, 'json', 'ligatures')
        end
      end
    end

    def export_mushaf_layouts(resource_content: nil)
      base_path = "tmp/export/mushaf_layouts"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.mushaf_layout.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        exporter = Exporter::ExportMushafLayout.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'mushaf-layout',
          cardinality_type: ResourceContent::CardinalityType::OnePage
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        tags = [content.meta_value('tags'), exporter.mushaf&.riwayah&.name].compact # the riwayah from the mushaf row (P5.7)
        downloadable_resource = set_tags(downloadable_resource, tags)

        if !content.name.include?('image')
          docx = exporter.export_docs
          create_download_file(downloadable_resource, docx, 'docx')
        end
        sqlite = exporter.export_sqlite
        json = exporter.export_json

        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_quran_topics(resource_content: nil)
      base_path = Rails.root.join("tmp", "export", "quran_topics")
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_topics.approved
      list = list.where(id: resource_content.id) if resource_content

      list.find_each do |resource|
        puts "Exporting #{resource.name} (ID=#{resource.id})..."

        exporter = Exporter::ExportTopics.new(
          resource_content: resource,
          base_path:        base_path
        )

        dr = DownloadableResource.where(
          resource_content: resource,
          resource_type:    'ayah-topics',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        dr.name      ||= resource.name
        dr.language   = resource.language
        dr.published = true if dr.published.nil?
        dr.save(validate: false)

        sqlite_path = exporter.export_sqlite
        create_download_file(dr, sqlite_path, 'sqlite')
      end
    end

    def export_quranic_morphology_data(resource_content: nil)
      base_path = "tmp/export/morphology"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.morphology.approved

      if resource_content
        list = list.where(id: resource_content.id)
      end

      list.each do |resource|
        exporter = Exporter::ExportQuranicMorphology.new(
          resource_content: resource,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: resource,
          resource_type: 'morphology',
          cardinality_type: resource.cardinality_type
        ).first_or_initialize

        downloadable_resource.name ||= resource.name
        tags = ['Quranic Morphology', resource.name.split(/\s+/).last]
        downloadable_resource = set_tags(downloadable_resource, tags)

        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_ayah_themes
      # TODO: add tags
      base_path = "tmp/export/ayah_themse"
      FileUtils.mkdir_p(base_path)

      resource = ResourceContent.where(name: 'Ayah theme').first

      exporter = Exporter::ExportAyahTheme.new(
        resource_content: resource,
        base_path: base_path
      )

      downloadable_resource = DownloadableResource.where(
        resource_content: resource,
        resource_type: 'ayah-theme',
        cardinality_type: ResourceContent::CardinalityType::OneVerse
      ).first_or_initialize

      downloadable_resource.name ||= resource.name
      downloadable_resource.language = resource.language
      tags = [resource.language_name.humanize, 'Ayah Theme']
      downloadable_resource = set_tags(downloadable_resource, tags)

      sqlite = exporter.export_sqlite
      create_download_file(downloadable_resource, sqlite, 'sqlite')
    end

    def export_mutashabihat
      base_path = "tmp/export/mutashabihat"
      FileUtils.mkdir_p(base_path)

      resource = ResourceContent
                   .where(
                     sub_type: ResourceContent::SubType::Mutashabihat
                   )
                   .first

      exporter = Exporter::ExportMutashabihat.new(
        base_path: base_path,
        min_phrase_length: 3
      )

      json = exporter.export_json
      # sqlite = exporter.export_sqlite

      downloadable_resource = DownloadableResource.where(
        resource_content: resource,
        resource_type: 'mutashabihat',
        cardinality_type: ResourceContent::CardinalityType::OnePhrase
      ).first_or_initialize

      downloadable_resource.name ||= resource.name
      downloadable_resource.language = resource.language
      downloadable_resource = set_tags(downloadable_resource, ['Mutashabihat'])

      create_download_file(downloadable_resource, json, 'json')
      # create_download_file(downloadable_resource, sqlite, 'sqlite')
    end

    def export_similar_ayah
      base_path = "tmp/export/matching_ayah"
      FileUtils.mkdir_p(base_path)

      resource = ResourceContent.where(name: 'Similar Ayah').first_or_create

      exporter = Exporter::ExportMatchingAyah.new(
        base_path: base_path,
        min_match_score: 50
      )

      json = exporter.export_json
      sqlite = exporter.export_sqlite

      downloadable_resource = DownloadableResource.where(
        resource_content: resource,
        resource_type: 'similar-ayah',
        cardinality_type: ResourceContent::CardinalityType::OneVerse
      ).first_or_initialize

      downloadable_resource.name ||= resource.name
      downloadable_resource.language = resource.language
      downloadable_resource = set_tags(downloadable_resource, ['Similar Ayah'])

      create_download_file(downloadable_resource, json, 'json')
      create_download_file(downloadable_resource, sqlite, 'sqlite')
    end

    def export_tafsirs(resource_content: nil)
      base_path = "tmp/export/tafsirs"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.tafsirs.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        exporter = Exporter::ExportTafsir.new(
          resource_content: content,
          base_path: base_path
        )

        json = exporter.export_json
        sqlite = exporter.export_sqlite

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'tafsir',
          cardinality_type: ResourceContent::CardinalityType::NVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.language = content.language
        downloadable_resource = set_tags(downloadable_resource, [content.language_name.humanize])

        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_ayah_translations(resource_content: nil)
      base_path = "tmp/export/translations"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.translations.one_verse.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportTranslation.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'translation',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.language_id = content.language_id
        tags = []
        tags << content.language_name.humanize if content.language_name.present?

        if content.has_footnote?
          tags << 'With Footnotes'
        end
        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json(with_footnotes: false)
        sqlite = exporter.export_sqlite(with_footnotes: false)

        create_download_file(downloadable_resource, json, 'simple.json')
        create_download_file(downloadable_resource, sqlite, 'simple.sqlite')

        if content.has_footnote?
          json_with_footnotes = exporter.export_json_with_footnotes_tags
          json_with_inline_footnotes = exporter.export_json_with_inline_footnotes
          json_with_footnotes_chunks = exporter.export_json_with_footnotes_chunks

          sqlite_with_footnotes = exporter.export_sqlite_with_footnotes_tags
          sqlite_with_inline_footnotes = exporter.export_sqlite_with_inline_footnotes
          sqlite_with_footnotes_chunks = exporter.export_sqlite_with_footnotes_chunks

          create_download_file(downloadable_resource, json_with_footnotes, 'translation-with-footnote-tags.json')
          create_download_file(downloadable_resource, json_with_inline_footnotes, 'translation-with-inline-footnote.json')
          create_download_file(downloadable_resource, json_with_footnotes_chunks, 'translation-text-chunk.json')

          create_download_file(downloadable_resource, sqlite_with_footnotes, 'translation-with-footnote-tags.sqlite')
          create_download_file(downloadable_resource, sqlite_with_inline_footnotes, 'translation-with-inline-footnote.sqlite')
          create_download_file(downloadable_resource, sqlite_with_footnotes_chunks, 'translation-text-chunk.sqlite')
        end
      end
    end

    def export_ayah_transliteration
      base_path = "tmp/export/transliterations"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.transliteration.one_verse.approved

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportTransliteration.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'transliteration',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.language_id = content.language_id
        tags = [content.language_name.humanize, 'Transliteration']
        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        create_download_file(downloadable_resource, json, 'json')

        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_word_translations(resource_content: nil)
      base_path = "tmp/export/word_translations"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.translations.one_word.approved.where('records_count > 0')

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportWordTranslation.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'translation',
          cardinality_type: ResourceContent::CardinalityType::OneWord
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.language_id = content.language_id
        tags = [content.language_name.humanize, 'Translation']
        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_word_transliteration
      base_path = "tmp/export/word_transliterations"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.transliteration.one_word.approved

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportWordTransliteration.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'transliteration',
          cardinality_type: ResourceContent::CardinalityType::OneWord
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.language_id = content.language_id
        tags = [content.language_name.humanize, 'Transliteration']
        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_quran_metadata(resource_content: nil)
      base_path = "tmp/export/quran-metadata"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_metadata

      if resource_content
        list = list.where(id: resource_content.id)
      end

      list.each do |resource|
        exporter = Exporter::ExportQuranMetaData.new(
          resource_content: resource,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: resource,
          resource_type: 'quran-metadata',
          cardinality_type: resource.cardinality_type
        ).first_or_initialize

        downloadable_resource.name ||= resource.name
        tags = ['Quran', 'Metadata', resource.name]
        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_surah_recitation(resource_content: nil)
      base_path = "tmp/export/surah_recitation"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.recitations.one_chapter.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?
        recitation = Audio::Recitation.where(resource_content_id: content.id).first
        next if recitation.blank?
        recitation.name ||= content.name

        exporter = Exporter::ExportSurahRecitation.new(
          recitation: recitation,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'recitation',
          cardinality_type: ResourceContent::CardinalityType::OneChapter
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug

        tags = ['Recitation', recitation.recitation_style&.name, recitation.qirat_type&.name]

        tags += surah_recitation_segment_tags(content, recitation)

        if recitation.chapter_audio_files.size < 114
          tags << 'Partial'
        end

        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')

        if exporter.letter_segments?
          letter_segments_json = exporter.export_letter_segments_json
          letter_segments_sqlite = exporter.export_letter_segments_sqlite
          create_download_file(downloadable_resource, letter_segments_json, 'letter-segments-json')
          create_download_file(downloadable_resource, letter_segments_sqlite, 'letter-segments-sqlite')
        end
      end
    end

    def export_ayah_recitation(resource_content: nil)
      base_path = "tmp/export/ayah_recitation"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.recitations.one_verse.approved

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?
        recitation = Recitation.where(resource_content_id: content.id).first

        exporter = Exporter::ExportAyahRecitation.new(
          recitation: recitation,
          base_path: base_path,
          resource_content: content
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'recitation',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug

        tags = ['Recitation', recitation.recitation_style&.name, recitation.qirat_type&.name]

        if content.has_segments?
          tags << 'Word segments'
        end

        if recitation.audio_files.size < Verse.count
          tags << 'Partial'
        end

        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_wbw_recitation
      base_path = "tmp/export/word_recitation"
      FileUtils.mkdir_p(base_path)

      content = ResourceContent.recitations.one_word.approved.first
      exporter = Exporter::ExportWordRecitation.new(base_path: base_path)

      downloadable_resource = DownloadableResource.where(
        resource_content: content,
        resource_type: 'recitation',
        cardinality_type: ResourceContent::CardinalityType::OneWord
      ).first_or_initialize

      downloadable_resource.name ||= content.name
      downloadable_resource.slug ||=  content.slug

      tags = ['Recitation', 'Waseem Sharif']
      downloadable_resource = set_tags(downloadable_resource, tags)

      json = exporter.export_json
      sqlite = exporter.export_sqlite
      create_download_file(downloadable_resource, json, 'json')
      create_download_file(downloadable_resource, sqlite, 'sqlite')
    end

    def export_ayah_quran_script(resource_content: nil)
      base_path = "tmp/export/ayah_script"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_script.one_verse.approved
      list = list.where.not(id: QuranScript::ByVerse.distinct.pluck(:resource_content_id))

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportQuranAyahScript.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'quran-script',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug

        tags = ['Quran text']

        if content.meta_value('font').present?
          fonts = content.meta_value('font').split('or').map(&:strip)
          tags += fonts
        end

        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_wbw_quran_script(resource_content: nil)
      base_path = "tmp/export/wbw_script"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_script.one_word.approved
      list = list.where.not(id: QuranScript::ByWord.distinct.pluck(:resource_content_id))

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportQuranWordScript.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'quran-script',
          cardinality_type: ResourceContent::CardinalityType::OneWord
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug
        tags = ['Quran text', 'Hafs']

        if content.has_mushaf_layout?
          tags << 'Mushaf layout'
        end

        if content.meta_value('font').present?
          fonts = content.meta_value('font').split('or').map(&:strip)
          tags += fonts
        end

        downloadable_resource = set_tags(downloadable_resource, tags)

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_verse_qirat_script(resource_content: nil)
      base_path = "tmp/export/quran_script_ayah"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_script.one_verse.approved.where(
        id: QuranScript::ByVerse.distinct.pluck(:resource_content_id)
      )

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportQiratScriptByVerse.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'quran-script',
          cardinality_type: ResourceContent::CardinalityType::OneVerse
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug
        downloadable_resource = set_tags(downloadable_resource, quran_script_tags(content))

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_wbw_qirat_script(resource_content: nil)
      base_path = "tmp/export/quran_script_wbw"
      FileUtils.mkdir_p(base_path)

      list = ResourceContent.quran_script.one_word.approved.where(
        id: QuranScript::ByWord.distinct.pluck(:resource_content_id)
      )

      if resource_content.present?
        list = list.where(id: resource_content.id)
      end

      list.each do |content|
        next if !content.allow_publish_sharing?

        exporter = Exporter::ExportQiratScriptByWord.new(
          resource_content: content,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: content,
          resource_type: 'quran-script',
          cardinality_type: ResourceContent::CardinalityType::OneWord
        ).first_or_initialize

        downloadable_resource.name ||= content.name
        downloadable_resource.slug ||=  content.slug
        downloadable_resource = set_tags(downloadable_resource, quran_script_tags(content))

        json = exporter.export_json
        sqlite = exporter.export_sqlite
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    def export_page_images(resource_content: nil)
      # TODO
    end

    def export_ayah_images(resource_content: nil)
      # TODO
    end

    def export_word_images(resource_content: nil)
      # TODO
    end

    def export_surah_info(language: nil)
      list = ResourceContent
               .chapter_info
               .approved

      base_path = "tmp/export/surah_info"
      FileUtils.mkdir_p(base_path)

      if language.present?
        list = list.where(language_id: language.id)
      end

      list.each do |resource_content|
        exporter = Exporter::ExportSurahInfo.new(
          language: resource_content.language,
          base_path: base_path
        )

        downloadable_resource = DownloadableResource.where(
          resource_content: resource_content,
          resource_type: 'surah-info',
          cardinality_type: ResourceContent::CardinalityType::OneChapter,
          language: resource_content.language
        ).first_or_initialize

        downloadable_resource.name = "Surah Info - #{resource_content.language_name.humanize}"
        downloadable_resource.info = "Surah information in #{resource_content.language.name} language"
        downloadable_resource.save
        downloadable_resource = set_tags(downloadable_resource, ["Surah Info", resource_content.language.name])

        csv = exporter.export_csv
        json = exporter.export_json
        sqlite = exporter.export_sqlite

        create_download_file(downloadable_resource, csv, 'csv')
        create_download_file(downloadable_resource, json, 'json')
        create_download_file(downloadable_resource, sqlite, 'sqlite')
      end
    end

    protected

    # the quran-script resource row of a row-backed script, created on first export (P7.4)
    def riwayah_text_resource_content(script)
      rc = ResourceContent.find_or_initialize_by(slug: "#{script.slug}-text")
      if rc.new_record?
        rc.assign_attributes(name: "#{script.name} text", sub_type: ResourceContent::SubType::QuranText, cardinality_type: ResourceContent::CardinalityType::OneVerse,
                             resource_type: 'Script', resource_id: script.id, approved: script.enabled, meta_data: { 'script' => script.slug, 'riwayah' => script.riwayah&.slug })
        rc.save!(validate: false)
      end
      script.update_columns(ayah_resource_content_id: rc.id) if script.ayah_resource_content_id.nil?
      rc
    end

    def quran_script_tags(content)
      tags = ['Quran text']

      qirat_name = content.meta_value('qirat')
      tags << qirat_name if qirat_name.present?

      font = content.meta_value('font') || content.meta_value('font-face')
      tags += font.split('or').map(&:strip) if font.present?

      tags
    end

    def create_download_file(resource, file_path, file_type, file_name = nil)
      file = DownloadableFile.where(
        downloadable_resource_id: resource.id,
        file_type: file_type,
        ).first_or_initialize

      zipped = zip(file_path)
      file.name ||= file_name || "#{resource.name}.#{file_type}"

      file.file.attach(
        io: File.open(zipped),
        filename: File.basename(zipped),
        key: QulExportedFileKeyGenerator.generate_key(zipped, resource)
      )

      file.save(validate: false)
      resource.run_export_action
    end

    def zip(file_path)
      zip_path = "#{file_path}.zip"
      File.delete(zip_path) if File.exist?(zip_path)

      Zip::File.open(zip_path, create: true) do |zipfile|
        if File.directory?(file_path)
          Dir[File.join(file_path, '**', '**')].each do |file|
            next if File.directory?(file)
            entry_name = file.sub("#{file_path}/", '')
            zipfile.add(entry_name, file)
          end
        else
          zipfile.add(File.basename(file_path), file_path)
        end
      end

      zip_path
    end

    def surah_recitation_segment_tags(content, recitation)
      return [] unless content.has_segments?

      tags = ['Ayah segments']
      tags << 'Word segments' if recitation.has_word_segments?
      tags
    end

    def set_tags(download_resource, tags)
      download_resource.save(validate: false) if download_resource.new_record?

      if tags.present?
        existing_tags = download_resource.tag_names
        tags += existing_tags

        download_resource.tags = tags.join(',')
      end

      download_resource.save(validate: false)
      download_resource
    end
  end
end