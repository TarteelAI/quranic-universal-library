# frozen_string_literal: true

module Exports
  # The query string of the export pages (/exports/*), read the way the old pages read it: a value
  # of the wrong shape falls back to its default instead of failing, because scripts/export.js and
  # hand-typed URLs call these pages.
  class Options
    DEFAULT_SCRIPT = 'code_v1'
    FONT_SIZE = (8..200)
    PER_PAGE = (1..1000)
    # Fonts a mushaf page can be drawn in instead of its own (`?font=`), for tracing sheets.
    OUTLINE_FONTS = ['qpc-dotted', 'qpc-outline'].freeze
    CSS_CLASS = /\A[A-Za-z0-9_-]+\z/
    COLOR = /\A#?(\h{3}|\h{6})\z/
    MAX_WIDTH = (100..4000)
    PADDING = (0..400)

    def initialize(params)
      @params = params
    end

    def word
      string(:word).presence || '1:1:1'
    end

    def ayah
      string(:ayah).presence || '1:1'
    end

    # A script the ayah page knows (Ayahs::Page::SCRIPTS), else QPC V1.
    def script(allowed)
      value = string(:script)
      allowed.include?(value) ? value : DEFAULT_SCRIPT
    end

    def font_size
      integer(:font_size, 36).clamp(FONT_SIZE)
    end

    # Extra classes for the content element (`tracing-mushaf` greys the text and rules the lines),
    # kept only when each is a plain class name.
    def css_class
      string(:css_class).split.grep(CSS_CLASS).first(5).join(' ')
    end

    # The text colour (`#rgb` or `#rrggbb`, the `#` optional), else none: the page's black.
    def color
      value = string(:color)
      COLOR.match?(value) ? "##{value.delete_prefix('#').downcase}" : nil
    end

    # The widest a word or an ayah may be, in pixels: an ayah wraps there.
    def max_width
      integer(:max_width, 800).clamp(MAX_WIDTH)
    end

    # Space around the drawing, in pixels, so the marks that reach past a glyph's box are kept.
    def padding
      integer(:padding, 0).clamp(PADDING)
    end

    def outline_font
      value = string(:font)
      OUTLINE_FONTS.include?(value) ? value : nil
    end

    def mushaf_id
      integer(:mushaf_id, 1)
    end

    def page_number
      [integer(:page_number, 1), 1].max
    end

    def page
      [integer(:page, 1), 1].max
    end

    def per_page
      integer(:per_page, 100).clamp(PER_PAGE)
    end

    private

    def string(key)
      value = @params[key]
      value.is_a?(String) ? value.strip : ''
    end

    # Query params can arrive as arrays or hashes; anything that is not a plain integer string
    # falls back to the default.
    # The leading digits, as the old controller's `find` read them: scripts/export.js sends
    # `mushaf_id=2}`.
    def integer(key, default)
      value = @params[key]
      return default unless value.is_a?(String) || value.is_a?(Integer)

      value.to_s[/\A\s*\d+/]&.to_i || default
    end
  end
end
