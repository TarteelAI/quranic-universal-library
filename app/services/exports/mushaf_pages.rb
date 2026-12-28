# frozen_string_literal: true

module Exports
  # Pages of a mushaf drawn for export, with every word's location for the scripts that read word
  # positions. A mushaf is drawn in a font (its own, or an outline font), with one image per word
  # (`img` mushafs), or not at all (`svg` mushafs and fonts QUL cannot serve).
  class MushafPages
    Page = Data.define(:number, :font, :lines)
    Line = Data.define(:number, :centered, :surah_number, :bismillah, :ayahs)
    Ayah = Data.define(:verse_id, :words)
    Word = Data.define(:id, :word_id, :location, :verse_key, :position, :position_in_page, :char_type_name,
                       :css_class, :text, :image_url,)

    attr_reader :mushaf

    # The approved mushafs that can be drawn in their own font or images, by id: what the export
    # pickers offer.
    def self.drawable_mushafs(fonts: Previews.font_resolver)
      Mushaf.approved.order(:id).reject { |mushaf| new(mushaf, [], fonts:).rendering == 'none' }
    end

    # `choices: false` leaves out the mushafs to choose from (a `?bare=1` page has no toolbar).
    def initialize(mushaf, numbers, outline_font: nil, fonts: Previews.font_resolver, choices: true)
      @mushaf = mushaf
      @numbers = numbers.grep(1..mushaf.pages_count.to_i)
      @outline_font = outline_font
      @fonts = fonts
      @choices = choices
    end

    # font, image or none.
    def rendering
      @rendering ||= detect_rendering
    end

    def choices
      @choices ? self.class.drawable_mushafs(fonts: @fonts) : []
    end

    def pages
      return [] if rendering == 'none'

      words = page_words.group_by(&:page_number)
      alignments = MushafLineAlignment.where(mushaf_id: mushaf.id, page_number: @numbers).group_by(&:page_number)
      @numbers.map { |number| page(number, words.fetch(number, []), alignments.fetch(number, [])) }
    end

    def fonts
      return [] if rendering != 'font'

      @numbers.filter_map { |number| page_font(number) }.uniq(&:family)
    end

    # A surah's first line draws "header" in the common font as its frame.
    def surah_header_font = @fonts.named('quran-common')
    def surah_name_font = @fonts.named('surah-name-v4')
    def bismillah_font = @fonts.named('bismillah')

    def colour_palette?
      rendering == 'font' && @outline_font.nil? && mushaf.default_font_name == 'v4-tajweed'
    end

    private

    def detect_rendering
      return 'image' if mushaf.use_images?
      return 'font' if @outline_font || @fonts.named(mushaf.default_font_name)

      'none'
    end

    def page(number, words, alignments)
      lines = MushafLayouts::Page.build_lines(mushaf.lines_per_page, words, alignments)
      Page.new(number:, font: page_font(number)&.family, lines: lines.map { |line| export_line(line) })
    end

    def page_font(number)
      return if rendering != 'font'

      @page_fonts ||= {}
      @page_fonts[number] ||= @fonts.named(@outline_font || mushaf.default_font_name, page: number)
    end

    # mushaf_words and words are both in the Quran content database, so the word's location is joined.
    def page_words
      MushafWord
        .joins('LEFT OUTER JOIN words ON words.id = mushaf_words.word_id')
        .where(mushaf_id: mushaf.id, page_number: @numbers)
        .order('mushaf_words.page_number', 'mushaf_words.position_in_page')
        .select('mushaf_words.id', 'mushaf_words.word_id', 'mushaf_words.verse_id', 'mushaf_words.text',
                'mushaf_words.char_type_name', 'mushaf_words.css_class', 'mushaf_words.line_number',
                'mushaf_words.page_number', 'mushaf_words.position_in_verse', 'mushaf_words.position_in_page',
                'words.location AS word_location', 'words.verse_key AS word_verse_key',)
        .to_a
    end

    def export_line(line)
      ayahs = line.words.chunk_while { |a, b| a.verse_id == b.verse_id }.map do |words|
        Ayah.new(verse_id: words.first.verse_id, words: words.map { |word| export_word(word) })
      end
      Line.new(number: line.number, centered: line.centered, surah_number: line.surah_number,
               bismillah: line.bismillah, ayahs:,)
    end

    def export_word(word)
      image = rendering == 'image'
      Word.new(id: word.id, word_id: word.word_id, location: word.word_location, verse_key: word.word_verse_key,
               position: word.position_in_verse,
               position_in_page: word.position_in_page, char_type_name: word.char_type_name.to_s,
               css_class: word.css_class.presence,
               text: image ? '' : word.text.to_s, image_url: image ? word.image_url : nil,)
    end
  end
end
