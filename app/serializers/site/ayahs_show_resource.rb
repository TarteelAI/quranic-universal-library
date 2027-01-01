# frozen_string_literal: true

module Site
  class AyahsShowResource < ApplicationResource
    CHOICE = '{ id: number; name: string; language: string | null }'
    SELECTION = "selected: number[]; choices: Array<#{CHOICE}>".freeze
    AYAH_TEXT = 'Array<{ key: string; text: string }>'

    typelize tab: [:string, { enum: Ayahs::Page::TABS }], tabs: 'string[]'
    attribute(:tab) { |props| props[:page].tab }
    attribute(:tabs) { Ayahs::Page::TABS }

    typelize ayah: '{ key: string; number: number; surah: number; surahName: string; ' \
                   'surahTranslatedName: string | null; versesCount: number; text: string; ' \
                   'previousKey: string | null; nextKey: string | null }'
    attribute(:ayah) { |props| AyahsShowResource.camel(props[:summary].call.to_h) }

    one :font, source: proc { self[:page].font }, resource: FontFilesResource

    typelize surahs: 'Array<{ number: number; name: string; versesCount: number }>'
    attribute(:surahs) { Previews.surahs.map { |surah| AyahsShowResource.camel(surah.to_h) } }

    typelize script: :string, scripts: 'Array<{ value: string; label: string }>'
    attribute(:script) { |props| props[:page].script.value }
    attribute(:scripts) { Ayahs::Page::SCRIPTS.map { |script| { value: script.value, label: script.label } } }

    typelize text: { nullable: true }
    one :text, source: proc { self[:page].then { _1.tab == 'ayah' ? _1.text : nil } }, resource: Ayahs::TextResource

    typelize translations: "{ #{SELECTION}; entries: Array<{ id: number; name: string; " \
                           "locale: { code: string; direction: 'ltr' | 'rtl' }; html: string; " \
                           "footnotes: Array<{ id: number; text: string }> }> } | null"
    attribute(:translations) do |props|
      AyahsShowResource.for_tab(props, 'translations') do |page|
        selection, entries = page.translations
        AyahsShowResource.choices(selection).merge(entries: entries.map do |entry|
          entry.to_h.merge(locale: entry.locale.to_h, footnotes: entry.footnotes.map(&:to_h))
        end)
      end
    end

    typelize tafsirs: "{ #{SELECTION}; entries: Array<{ id: number; name: string; " \
                      "locale: { code: string; direction: 'ltr' | 'rtl' }; html: string; " \
                      "ayahs: #{AYAH_TEXT} }> } | null"
    attribute(:tafsirs) do |props|
      AyahsShowResource.for_tab(props, 'tafsirs') do |page|
        selection, entries = page.tafsirs
        AyahsShowResource.choices(selection).merge(entries: entries.map do |entry|
          entry.to_h.merge(locale: entry.locale.to_h, ayahs: entry.ayahs.map(&:to_h))
        end)
      end
    end

    typelize words: "{ #{SELECTION}; rows: Array<{ position: number; location: string; arabic: string; " \
                    "translation: string | null }> } | null"
    attribute(:words) do |props|
      AyahsShowResource.for_tab(props, 'words') do |page|
        selection, rows = page.words
        AyahsShowResource.choices(selection).merge(rows: rows.map(&:to_h))
      end
    end

    typelize theme: "{ theme: { html: string; keywords: string[]; ayahs: #{AYAH_TEXT} } | null } | null"
    attribute(:theme) do |props|
      AyahsShowResource.for_tab(props, 'theme') do |page|
        theme = page.theme
        { theme: theme&.to_h&.merge(ayahs: theme.ayahs.map(&:to_h)) }
      end
    end

    typelize transliteration: "{ #{SELECTION}; html: string | null } | null"
    attribute(:transliteration) do |props|
      AyahsShowResource.for_tab(props, 'transliteration') do |page|
        selection, html = page.transliteration
        AyahsShowResource.choices(selection).merge(html:)
      end
    end

    typelize topics: '{ items: Array<{ id: number; name: string; arabicName: string | null; ' \
                     'description: string | null }> } | null'
    attribute(:topics) do |props|
      AyahsShowResource.for_tab(props, 'topics') do |page|
        { items: page.topics.map { |topic| AyahsShowResource.camel(topic.to_h) } }
      end
    end

    typelize recitation: "{ #{SELECTION}; audio: { granularity: 'ayah' | 'surah'; url: string; " \
                         "from: number | null; to: number | null; hafs: boolean; riwayah: string | null; " \
                         "words: Array<{ position: number; from: number; to: number }>; " \
                         "ayahWords: Array<{ position: number; text: string }> } | null } | null"
    attribute(:recitation) do |props|
      AyahsShowResource.for_tab(props, 'recitation') do |page|
        selection, audio = page.recitation
        AyahsShowResource.choices(selection).merge(audio: audio && AyahsShowResource.audio(audio))
      end
    end

    class << self
      def for_tab(props, name)
        page = props[:page]
        page.tab == name ? yield(page) : nil
      end

      def choices(selection)
        { selected: selection.selected, choices: selection.choices.map(&:to_h) }
      end

      def audio(audio)
        { granularity: audio.granularity, url: audio.url, from: audio.from, to: audio.to,
          hafs: audio.hafs, riwayah: audio.riwayah, words: audio.words.map(&:to_h),
          ayahWords: audio.ayah_words.map(&:to_h), }
      end

      def camel(hash)
        hash.transform_keys { |key| key.to_s.camelize(:lower).to_sym }
      end
    end
  end
end
