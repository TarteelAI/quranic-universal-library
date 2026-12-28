# frozen_string_literal: true

module Exports
  # One word in one script (an Ayahs::Page::Text, so the ayah page's text serializer draws it):
  # a glyph in its mushaf page's font, or a text column in the script's font. Words have no
  # image, so the image script falls back to QPC V1.
  class WordText
    def self.scripts
      Ayahs::Page::SCRIPTS.reject { |script| script.rendering == 'image' }
    end

    def initialize(word, script, fonts: Previews.font_resolver)
      @word = word
      @script = Ayahs::Page::SCRIPTS_BY_VALUE.fetch(script)
      @fonts = fonts
    end

    def call
      @script.rendering == 'glyph' ? glyph : text
    end

    private

    def glyph
      column, page_column = Ayahs::Page::GLYPHS.fetch(@script.value)
      font = @fonts.named(@script.font, page: @word.read_attribute(page_column).to_i.clamp(1, 604))
      Ayahs::Page::Text.new(script: @script.value, rendering: 'glyph', text: nil,
                            glyphs: [Ayahs::Page::Glyph.new(text: @word.read_attribute(column).to_s,
                                                            font: font&.family,)],
                            image_url: nil, fonts: [font].compact, colour_palette: @script.value == 'code_v4',)
    end

    def text
      value = @word.read_attribute(@script.value).to_s
      if @script.rendering == 'html'
        value = Rails::HTML5::SafeListSanitizer.new.sanitize(value, tags: ['rule'], attributes: ['class'])
      end
      Ayahs::Page::Text.new(script: @script.value, rendering: @script.rendering, text: value, glyphs: [],
                            image_url: nil, fonts: [@fonts.named(@script.font)].compact, colour_palette: false,)
    end
  end
end
