# frozen_string_literal: true

module Ayahs
  # One ayah and what QUL holds about it, a tab at a time (/ayah/:key). Each tab reads only its
  # own rows. A choice that names no approved resource falls back to the first one, so a stale or
  # hand-typed URL still shows something.
  class Page
    TABS = ['ayah', 'translations', 'tafsirs', 'words', 'theme', 'transliteration', 'topics', 'recitation'].freeze
    DEFAULT_TRANSLATION = 131
    MAX_TRANSLATIONS = 10
    MAX_TAFSIRS = 5

    # rendering: text (a text column in a font), html (tajweed rule tags), glyph (QPC page fonts,
    # word by word) or image.
    Script = Data.define(:value, :label, :rendering, :font)
    SCRIPTS = [
      Script.new('text_qpc_hafs', 'QPC Hafs', 'text', 'qpc-hafs'),
      Script.new('text_uthmani', 'Uthmani (Me Quran)', 'text', 'me_quran'),
      Script.new('text_uthmani_simple', 'Uthmani (simple)', 'text', 'me_quran'),
      Script.new('text_uthmani_tajweed', 'Uthmani Tajweed', 'html', 'qpc-hafs'),
      Script.new('text_qpc_hafs_tajweed', 'QPC Hafs Tajweed', 'html', 'qpc-hafs'),
      Script.new('text_imlaei', 'Imlaei', 'text', 'qpc-hafs'),
      Script.new('text_imlaei_simple', 'Imlaei (without tashkeel)', 'text', 'qpc-hafs'),
      Script.new('text_indopak', 'Indopak', 'text', 'indopak-nastaleeq'),
      Script.new('text_indopak_nastaleeq', 'Indopak Nastaleeq', 'text', 'indopak-nastaleeq'),
      Script.new('text_qpc_nastaleeq', 'QPC Nastaleeq', 'text', 'qpc-nastaleeq'),
      Script.new('text_qpc_nastaleeq_hafs', 'QPC Nastaleeq Hafs', 'text', 'qpc-nastaleeq'),
      Script.new('text_digital_khatt', 'Digital Khatt v2', 'text', 'digitalkhatt-v2'),
      Script.new('text_digital_khatt_v1', 'Digital Khatt v1', 'text', 'digitalkhatt'),
      Script.new('text_digital_khatt_indopak', 'Digital Khatt Indopak', 'text', 'digitalkhatt-indopak'),
      Script.new('code_v1', 'QPC V1 (page fonts)', 'glyph', 'v1'),
      Script.new('code_v2', 'QPC V2 (page fonts)', 'glyph', 'v2'),
      Script.new('code_v4', 'QPC V4 Tajweed (page fonts)', 'glyph', 'v4-tajweed'),
      Script.new('image', 'Image', 'image', nil),
    ].freeze
    SCRIPTS_BY_VALUE = SCRIPTS.index_by(&:value).freeze
    # Glyph scripts: the column with the glyph codes and the column with its mushaf page.
    GLYPHS = { 'code_v1' => ['code_v1', 'page_number'], 'code_v2' => ['code_v2', 'v2_page'],
               'code_v4' => ['code_v2', 'v2_page'], }.freeze

    Summary = Data.define(:key, :number, :surah, :surah_name, :surah_translated_name, :verses_count, :text,
                          :previous_key, :next_key,)
    Choice = Data.define(:id, :name, :language)
    Selection = Data.define(:selected, :choices)
    AyahText = Data.define(:key, :text)
    Glyph = Data.define(:text, :font)
    Text = Data.define(:script, :rendering, :text, :glyphs, :image_url, :fonts, :colour_palette)
    Footnote = Data.define(:id, :text)
    Translation = Data.define(:id, :name, :locale, :html, :footnotes)
    Tafsir = Data.define(:id, :name, :locale, :html, :ayahs)
    WordRow = Data.define(:position, :location, :arabic, :translation)
    Theme = Data.define(:html, :keywords, :ayahs)
    TopicRow = Data.define(:id, :name, :arabic_name, :description)

    attr_reader :verse

    def initialize(verse, params, fonts: Previews.font_resolver)
      @verse = verse
      @params = params
      @fonts = fonts
    end

    def tab
      TABS.include?(@params[:tab].to_s) ? @params[:tab].to_s : TABS.first
    end

    def chapter
      @chapter ||= verse.chapter
    end

    def summary
      previous_key, next_key = neighbours
      Summary.new(key: verse.verse_key, number: verse.verse_number, surah: chapter.id,
                  surah_name: chapter.name_simple,
                  surah_translated_name: chapter.translated_names.english.first&.name,
                  verses_count: chapter.verses_count, text: verse.text_qpc_hafs,
                  previous_key:, next_key:,)
    end

    def font
      @fonts.named('qpc-hafs')
    end

    def script
      SCRIPTS_BY_VALUE.fetch(@params[:script].to_s, SCRIPTS.first)
    end

    def text
      script = self.script
      case script.rendering
      when 'image'
        Text.new(script: script.value, rendering: 'image', text: nil, glyphs: [],
                 image_url: verse.image_url(type: 'v1', format: 'png'), fonts: [], colour_palette: false,)
      when 'glyph' then glyph_text(script)
      else plain_text(script)
      end
    end

    def translation_choices
      choices(:translations) { ResourceContent.translations.one_verse }
    end

    def translations
      ids = selected_ids(:translations, translation_choices, [DEFAULT_TRANSLATION], MAX_TRANSLATIONS)
      rows = verse.translations.where(resource_content_id: ids).includes(:foot_notes).index_by(&:resource_content_id)
      entries = ids.filter_map { |id| rows[id] && translation_entry(rows[id], resource(:translations, id)) }
      [Selection.new(selected: ids, choices: translation_choices), entries]
    end

    def tafsir_choices
      choices(:tafsirs) { ResourceContent.tafsirs }
    end

    def tafsirs
      ids = selected_ids(:tafsirs, tafsir_choices, tafsir_choices.first(1).map(&:id), MAX_TAFSIRS)
      rows = tafsir_rows(ids)
      groups = groups(rows.values.map { |row| [row.start_verse_id, row.end_verse_id] })
      entries = ids.filter_map { |id| rows[id] && tafsir_entry(rows[id], groups) }
      [Selection.new(selected: ids, choices: tafsir_choices), entries]
    end

    def word_translation_choices
      choices(:word_translations) { ResourceContent.translations.one_word }
    end

    def words
      id = selected_id(:word_translation, word_translation_choices)
      words = verse.words.words.reorder(:position).to_a
      texts = {}
      texts = WordTranslation.where(word_id: words.map(&:id), resource_content_id: id).pluck(:word_id, :text).to_h if id
      rows = words.map { |word| word_row(word, texts[word.id]) }
      [Selection.new(selected: [id].compact, choices: word_translation_choices), rows]
    end

    def theme
      theme = AyahTheme.for_verse(verse)
      return unless theme

      range = [theme.verse_id_from, theme.verse_id_to]
      Theme.new(html: Previews.sanitize(theme.theme), keywords: Array(theme.keywords).map(&:to_s),
                ayahs: groups([range])[range] || [],)
    end

    def transliteration_choices
      choices(:transliterations) { ResourceContent.transliteration.one_verse }
    end

    def transliteration
      id = selected_id(:transliteration, transliteration_choices)
      row = id && ::Transliteration.find_by(verse_id: verse.id, resource_content_id: id)
      [Selection.new(selected: [id].compact, choices: transliteration_choices),
       row && Previews.sanitize(row.text),]
    end

    def topics
      verse.topics.order(:name).map do |topic|
        TopicRow.new(id: topic.id, name: topic.name.presence || "Topic #{topic.id}", arabic_name: topic.arabic_name,
                     description: topic.description.presence && Previews.plain(topic.description),)
      end
    end

    def recitation_choices
      choices(:recitations) { ResourceContent.recitations }
    end

    def recitation
      id = selected_id(:reciter, recitation_choices)
      content = id && resource(:recitations, id)
      audio = content && RecitationAudio.new(verse).clip(content)
      [Selection.new(selected: [id].compact, choices: recitation_choices), audio]
    end

    private

    # The keys of the ayahs before and after this one, in one query.
    def neighbours
      index = verse.verse_index
      keys = Verse.where(verse_index: [index - 1, index + 1]).pluck(:verse_index, :verse_key).to_h
      [keys[index - 1], keys[index + 1]]
    end

    # The approved resource contents of one kind, loaded once: the choices are built from them and
    # the chosen ones are read from them.
    def resources(kind)
      @resources ||= {}
      @resources[kind] ||= yield.approved.order(:priority, :id).includes(:language).index_by(&:id)
    end

    def resource(kind, id)
      @resources.fetch(kind)[id]
    end

    def choices(kind, &)
      @choices ||= {}
      @choices[kind] ||= resources(kind, &).values.map { |rc| choice(rc) }
    end

    def choice(content)
      Choice.new(id: content.id, name: content.name.to_s, language: content.language&.name.to_s.titleize.presence)
    end

    # The first unarchived tafsir row of each resource that covers this ayah.
    def tafsir_rows(ids)
      ::Tafsir.where(archived: false, resource_content_id: ids)
        .where('start_verse_id <= :id AND end_verse_id >= :id', id: verse.id)
        .order(:id).group_by(&:resource_content_id).transform_values(&:first)
    end

    # The ayahs each [from, to] verse id range covers, for ranges of more than one ayah, in one
    # query for all of them.
    def groups(ranges)
      spans = ranges.uniq.select { |from, to| from && to && from != to }.index_with { |range| Range.new(*range.minmax) }
      return {} if spans.empty?

      verses = Verse.where(id: spans.values.flat_map(&:to_a).uniq).order(:verse_index)
        .pluck(:id, :verse_key, :text_qpc_hafs)
      spans.transform_values { |span| ayah_texts(verses, span) }
    end

    def ayah_texts(verses, span)
      verses.filter_map { |id, key, text| AyahText.new(key:, text:) if span.cover?(id) }
    end

    def plain_text(script)
      value = verse.read_attribute(script.value).to_s
      value = tajweed_html(value) if script.rendering == 'html'
      Text.new(script: script.value, rendering: script.rendering, text: value, glyphs: [], image_url: nil,
               fonts: [@fonts.named(script.font)].compact, colour_palette: false,)
    end

    # Tajweed text marks its rules with <rule class=…> (text_uthmani_tajweed) or <r class=…>
    # (text_qpc_hafs_tajweed); both come out as <rule>, which the page's tajweed styles colour.
    def tajweed_html(value)
      Rails::HTML5::SafeListSanitizer.new.sanitize(value, tags: ['rule', 'r'], attributes: ['class'])
        .gsub(%r{<(/?)r(?=[\s>])}, '<\1rule')
    end

    def translation_entry(row, content)
      Translation.new(id: row.resource_content_id, name: content&.name.to_s, locale: Previews.locale(content, 'en'),
                      html: Previews.sanitize(row.text),
                      footnotes: row.foot_notes.sort_by(&:id).map { |note| footnote(note) },)
    end

    def footnote(note)
      Footnote.new(id: note.id, text: Previews.sanitize(note.text))
    end

    def tafsir_entry(row, groups)
      content = resource(:tafsirs, row.resource_content_id)
      Tafsir.new(id: row.resource_content_id, name: content&.name.to_s, locale: Previews.locale(content, 'ar'),
                 html: Previews.sanitize(row.text), ayahs: groups[[row.start_verse_id, row.end_verse_id]] || [],)
    end

    def word_row(word, translation)
      WordRow.new(position: word.position, location: word.location,
                  arabic: word.text_qpc_hafs.presence || word.text_uthmani,
                  translation: translation.presence && Previews.plain(translation),)
    end

    # Ids from a comma list in the query string, kept only when they name a choice, in the order
    # given; `fallback` when none does.
    def selected_ids(param, choices, fallback, max)
      allowed = choices.to_set(&:id)
      ids = @params[param].to_s.split(',').map(&:to_i).uniq.select { |id| allowed.include?(id) }.first(max)
      ids.presence || fallback.select { |id| allowed.include?(id) }.presence || choices.first(1).map(&:id)
    end

    # One id; with none chosen, the first English choice, else the first.
    def selected_id(param, choices)
      english = choices.find { |choice| choice.language == 'English' }
      selected_ids(param, choices, [english&.id].compact, 1).first
    end

    def glyph_text(script)
      column, page_column = GLYPHS.fetch(script.value)
      words = ::Word.where(verse_id: verse.id).reorder(:position).pluck(column, page_column)
      fonts = words.map(&:last).uniq.index_with { |page| page_font(script, page) }
      Text.new(script: script.value, rendering: 'glyph', text: nil, glyphs: glyphs(words, fonts), image_url: nil,
               fonts: fonts.values.compact.uniq(&:family), colour_palette: script.value == 'code_v4',)
    end

    def glyphs(words, fonts)
      words.map { |code, page| Glyph.new(text: code.to_s, font: fonts[page]&.family) }
    end

    def page_font(script, page)
      @fonts.named(script.font, page: page.to_i.clamp(1, glyph_pages))
    end

    # the per-page glyph faces exist for the Hafs glyph mushafs only (P7.1)
    def glyph_pages
      @glyph_pages ||= ::Script.glyph_pages_count
    end
  end
end
