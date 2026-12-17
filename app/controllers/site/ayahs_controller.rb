# frozen_string_literal: true

module Site
  # /ayah/:key as a page (Ayahs::PageRequest): the ayah and one tab of what QUL holds about it
  # (Ayahs::Page). The open tab and its choices are in the query string; each tab's prop is
  # filled only while that tab is open, so a tab switch is a partial reload of that prop.
  class AyahsController < InertiaController
    PARAMS = [:tab, :script, :translations, :tafsirs, :word_translation, :transliteration, :reciter].freeze

    def show
      verse = Verse.find_by(verse_key: params[:key].to_s)
      raise ActiveRecord::RecordNotFound, 'No such ayah' unless verse

      @page = Ayahs::Page.new(verse, params.permit(*PARAMS))
      summary = @page.summary
      @summary = summary
      render_inertia 'site/AyahPage', meta: page_meta(
        title: "Surah #{summary.surah_name} #{summary.key} - QUL",
        description: "Ayah #{summary.key} of Surah #{summary.surah_name}: its text in every script, translations, " \
                     "tafsirs, word by word translation, theme, transliteration, topics and recitations.",
        path: "/ayah/#{summary.key}",
      )
    end
  end
end
