# frozen_string_literal: true

module Site
  class AyahsController < InertiaController
    PARAMS = [:tab, :script, :translations, :tafsirs, :word_translation, :transliteration, :reciter].freeze

    def show
      verse = Verse.find_by(verse_key: params[:key].to_s)
      raise ActiveRecord::RecordNotFound, 'No such ayah' unless verse

      @page = Ayahs::Page.new(verse, params.permit(*PARAMS))
      # Called only when the `ayah` prop is asked for, so a tab's partial reload skips its queries.
      @summary = lazy { @page.summary }
      key = verse.verse_key
      surah_name = @page.chapter.name_simple
      render_inertia 'site/AyahPage', meta: page_meta(
        title: "Surah #{surah_name} #{key} - QUL",
        description: "Ayah #{key} of Surah #{surah_name}: its text in every script, translations, " \
                     "tafsirs, word by word translation, theme, transliteration, topics and recitations.",
        path: "/ayah/#{key}",
      )
    end

    private

    def lazy
      value = nil
      -> { value ||= yield }
    end
  end
end
