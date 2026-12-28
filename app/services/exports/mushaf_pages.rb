# frozen_string_literal: true

module Exports
  # Pages of a mushaf drawn for export (/exports/mushaf_page and /exports/mushaf): each page's
  # lines (MushafLayouts::Page.build_lines) with every word's location, so scripts can read word
  # positions, and the fonts the pages are drawn in. Words, alignments and word locations are read
  # in one query each for all the pages, whatever their number.
  #
  # A mushaf is drawn in a font (its own, or an outline font for tracing), with images (`img`
  # mushafs: one picture per word), or not at all (`svg` mushafs and fonts QUL cannot serve).
  class MushafPages
    Page = Data.define(:number, :font, :lines)
    Line = Data.define(:number, :centered, :surah_number, :bismillah, :ayahs)
    Ayah = Data.define(:verse_id, :words)
    Word = Data.define(:id, :word_id, :location, :verse_key, :position, :position_in_page, :char_type_name,
                       :css_class, :text, :image_url,)

    attr_reader :mushaf

    def initialize(mushaf, numbers, outline_font: nil, fonts: Previews.font_resolver)
      @mushaf = mushaf
      @numbers = numbers.grep(1..mushaf.pages_count.to_i)
      @outline_font = outline_font
      @fonts = fonts
    end

    # font, image or none.
    def rendering
      return 'image' if mushaf.use_images?
      return 'font' if @outline_font || @fonts.named(mushaf.default_font_name)

      'none'
    end

    def pages
      return [] if rendering == 'none'

      words = page_words.group_by(&:page_number)
      alignments = MushafLineAlignment.where(mushaf_id: mushaf.id, page_number: @numbers).group_by(&:page_number)
      locations = word_locations(words.values.flatten)
      @numbers.map { |number| page(number, words.fetch(number, []), alignments.fetch(number, []), locations) }
    end

    # The text fonts of the pages (none for an image mushaf).
    def fonts
      return [] if rendering != 'font'

      @numbers.filter_map { |number| page_font(number) }.uniq(&:family)
    end

    # A surah's first line shows a frame ("header" in the common font) and its name.
    def surah_header_font = @fonts.named('quran-common')
    def surah_name_font = @fonts.named('surah-name-v4')
    def bismillah_font = @fonts.named('bismillah')

    # The V4 Tajweed fonts draw in colour: the page sets their palette.
    def colour_palette?
      rendering == 'font' && @outline_font.nil? && mushaf.default_font_name == 'v4-tajweed'
    end

    private

    def page(number, words, alignments, locations)
      lines = MushafLayouts::Page.build_lines(mushaf.lines_per_page, words, alignments)
      Page.new(number:, font: page_font(number)&.family, lines: lines.map { |line| export_line(line, locations) })
    end

    def page_font(number)
      return if rendering != 'font'

      @page_fonts ||= {}
      @page_fonts[number] ||= @fonts.named(@outline_font || mushaf.default_font_name, page: number)
    end

    def page_words
      MushafWord
        .where(mushaf_id: mushaf.id, page_number: @numbers)
        .order(:page_number, :position_in_page)
        .select(:id, :word_id, :verse_id, :text, :char_type_name, :css_class, :line_number, :page_number,
                :position_in_verse, :position_in_page,)
        .to_a
    end

    # word id => [location, verse key]
    def word_locations(words)
      ids = words.filter_map(&:word_id).uniq
      ::Word.unscoped.where(id: ids).pluck(:id, :location, :verse_key).to_h { |id, *rest| [id, rest] }
    end

    def export_line(line, locations)
      ayahs = line.words.chunk_while { |a, b| a.verse_id == b.verse_id }.map do |words|
        Ayah.new(verse_id: words.first.verse_id, words: words.map { |word| export_word(word, locations) })
      end
      Line.new(number: line.number, centered: line.centered, surah_number: line.surah_number,
               bismillah: line.bismillah, ayahs:,)
    end

    def export_word(word, locations)
      location, verse_key = locations[word.word_id]
      image = rendering == 'image'
      Word.new(id: word.id, word_id: word.word_id, location:, verse_key:, position: word.position_in_verse,
               position_in_page: word.position_in_page, char_type_name: word.char_type_name.to_s,
               css_class: word.css_class.presence,
               text: image ? '' : word.text.to_s, image_url: image ? word.image_url : nil,)
    end
  end
end
