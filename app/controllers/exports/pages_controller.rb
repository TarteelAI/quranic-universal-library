# frozen_string_literal: true

module Exports
  # The export pages draw a word, an ayah or mushaf pages alone in `#content`, named by its
  # `data-file-name`, for scripts/export.js and the image tool (/exports/images) to capture; their
  # layout leaves out the theme and analytics so the picture never depends on the visitor.
  class PagesController < InertiaController
    KINDS = ['word', 'ayah', 'mushaf_page'].freeze

    before_action(except: [:index, :images]) do
      @render_target = true
      @bare = params[:bare] == '1'
    end

    def index
      @word_scripts = WordText.scripts
      @ayah_scripts = Ayahs::Page::SCRIPTS
      @mushafs = MushafPages.drawable_mushafs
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
      @mushafs = MushafPages.drawable_mushafs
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
      raise ActiveRecord::RecordNotFound, 'No such page' if @page_number > @mushaf.pages_count.to_i

      @pages = mushaf_pages([@page_number])
      @file_name = "mushaf/#{@mushaf.id}/#{@page_number}"
      render_export 'exports/MushafPageExportPage', "#{@mushaf.name}, page #{@page_number}"
    end

    def mushaf
      @mushaf = Mushaf.find(options.mushaf_id)
      numbers = page_numbers
      @pages = mushaf_pages(numbers)
      @file_name = "mushaf/#{@mushaf.id}/#{@page}"
      render_export 'exports/MushafExportPage', "#{@mushaf.name}, pages #{numbers.first} to #{numbers.last}"
    end

    private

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

    def mushaf_pages(numbers)
      MushafPages.new(@mushaf, numbers, outline_font: options.outline_font, choices: !@bare)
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
