# frozen_string_literal: true

module Exports
  # The export pages (/exports/word, /exports/ayah, /exports/mushaf_page, /exports/mushaf): a word,
  # an ayah or mushaf pages drawn alone in `#content`, whose `data-file-name` scripts/export.js
  # names the picture after. Their query strings are the old pages' (Exports::Options). A person
  # also gets a toolbar to change them; the browser scripts drive and print without it.
  #
  # The layout leaves out the theme and analytics: these pages are captured by scripts, and the
  # picture must not depend on the visitor's theme.
  #
  # /exports is the index of these pages, a contribution tool in the site's own layout: a form for
  # each that opens it. /exports/images saves them as pictures in the browser: it loads each page
  # in a frame and draws `#content` onto a canvas, so the server only serves the pages.
  class PagesController < InertiaController
    KINDS = ['word', 'ayah', 'mushaf_page'].freeze

    before_action(except: [:index, :images]) { @render_target = true }

    def index
      @word_scripts = WordText.scripts
      @ayah_scripts = Ayahs::Page::SCRIPTS
      @mushafs = Mushaf.where(enabled: true).order(:id).pluck(:id, :name, :pages_count)
      render_inertia 'exports/ExportsIndexPage', meta: page_meta(
        title: 'Export images - QUL',
        description: 'Draw a word, an ayah or a mushaf page alone in any Quran script, to capture as a picture, ' \
                     'and check the lines of a whole mushaf.',
      )
    end

    def images
      @kind = KINDS.include?(params[:kind]) ? params[:kind] : 'ayah'
      @word_scripts = WordText.scripts
      @ayah_scripts = Ayahs::Page::SCRIPTS
      @mushafs = Mushaf.where(enabled: true).order(:id).pluck(:id, :name, :pages_count)
      @surahs = Surahs.all
      render_inertia 'exports/ImageExportPage', meta: page_meta(
        title: 'Save Quran images - QUL',
        description: 'Save a word, an ayah or a mushaf page as a PNG, JPEG or WebP picture, in any Quran script, ' \
                     'colour and size, one at a time or a range in a zip. Drawn in your browser.',
      )
    end

    def word
      @key = options.word
      word = @key.include?(':') ? ::Word.find_by(location: @key) : ::Word.find_by(word_index: @key)
      raise ActiveRecord::RecordNotFound, 'No such word' unless word

      @word = word
      @script = options.script(WordText.scripts.map(&:value))
      @text = WordText.new(word, @script).call
      @scripts = WordText.scripts
      @file_name = "word/#{@script}/#{word.location.tr(':', '/')}"
      render_export 'exports/WordExportPage', "Word #{word.location}"
    end

    def ayah
      @key = options.ayah
      verse = @key.include?(':') ? Verse.find_by(verse_key: @key) : Verse.find_by(verse_index: @key)
      raise ActiveRecord::RecordNotFound, 'No such ayah' unless verse

      @verse = verse
      @scripts = Ayahs::Page::SCRIPTS
      @script = options.script(@scripts.map(&:value))
      @text = Ayahs::Page.new(verse, { script: @script }).text
      @file_name = "ayah/#{@script}/#{verse.chapter_id}/#{verse.verse_number}"
      render_export 'exports/AyahExportPage', "Ayah #{verse.verse_key}"
    end

    def mushaf_page
      @mushaf = Mushaf.find(options.mushaf_id)
      @page_number = options.page_number
      @pages = MushafPages.new(@mushaf, [@page_number], outline_font: options.outline_font)
      @file_name = "mushaf/#{@mushaf.id}/#{@page_number}"
      render_export 'exports/MushafPageExportPage', "#{@mushaf.name}, page #{@page_number}"
    end

    # Many pages at once, `per_page` at a time, to check a whole mushaf's lines.
    def mushaf
      @mushaf = Mushaf.find(options.mushaf_id)
      numbers = page_numbers
      @pages = MushafPages.new(@mushaf, numbers, outline_font: options.outline_font)
      @file_name = "mushaf/#{@mushaf.id}/#{options.page_number}"
      render_export 'exports/MushafExportPage', "#{@mushaf.name}, pages #{numbers.first} to #{numbers.last}"
    end

    private

    # The mushaf pages of the chosen set of `per_page`.
    def page_numbers
      @per_page = options.per_page
      @page_count = [(@mushaf.pages_count.to_f / @per_page).ceil, 1].max
      @page = options.page.clamp(1, @page_count)
      first = ((@page - 1) * @per_page) + 1
      (first..[first + @per_page - 1, @mushaf.pages_count.to_i].min).to_a
    end

    def options
      @options ||= Options.new(params)
    end

    def render_export(page, title)
      @font_size = options.font_size
      @color = options.color
      @max_width = options.max_width
      @padding = options.padding
      @css_class = options.css_class
      @outline_font = options.outline_font
      render_inertia page, meta: page_meta(title: "#{title} - Export - QUL", robots: 'noindex')
    end
  end
end
