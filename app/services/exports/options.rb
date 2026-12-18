# frozen_string_literal: true

module Exports
  # The query string of the export pages (/exports/*). A value of the wrong shape falls back to its
  # default instead of failing, because scripts/export.js and hand-typed URLs call these pages.
  class Options
    DEFAULT_SCRIPT = 'code_v1'
    FONT_SIZE = (8..200)
    # Each page of a set is drawn in full and server-rendered, so a set stays small.
    PER_PAGE = (1..50)
    # Fonts a mushaf page can be drawn in instead of its own (`?font=`), for tracing sheets.
    OUTLINE_FONTS = ['qpc-dotted', 'qpc-outline'].freeze
    CSS_CLASS = /\A[A-Za-z0-9_-]+\z/
    COLOR = /\A#?(\h{3}|\h{6})\z/
    MAX_WIDTH = (100..4000)
    PADDING = (0..400)
    # The largest integer column value: a bigger id or page number would raise ActiveModel::RangeError.
    INTEGER_MAX = (2**31) - 1

    def initialize(params)
      @params = params
    end

    def word
      string(:word).presence || '1:1:1'
    end

    def ayah
      string(:ayah).presence || '1:1'
    end

    def script(allowed)
      value = string(:script)
      allowed.include?(value) ? value : DEFAULT_SCRIPT
    end

    def font_size
      integer(:font_size, 36).clamp(FONT_SIZE)
    end

    # `tracing-mushaf` greys the text and rules the lines.
    def css_class
      string(:css_class).split.grep(CSS_CLASS).first(5).join(' ')
    end

    # `#rgb` or `#rrggbb` (the `#` optional), else nil: the page's black.
    def color
      value = string(:color)
      COLOR.match?(value) ? "##{value.delete_prefix('#').downcase}" : nil
    end

    # An ayah wraps at this width, in px.
    def max_width
      integer(:max_width, 800).clamp(MAX_WIDTH)
    end

    # Space around the drawing, in px, so the marks that reach past a glyph's box are kept.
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
      integer(:per_page, PER_PAGE.max).clamp(PER_PAGE)
    end

    private

    def string(key)
      value = @params[key]
      value.is_a?(String) ? value.strip : ''
    end

    # The leading digits, as the old controller's `find` read them (scripts/export.js sends
    # `mushaf_id=2}`); arrays, hashes and other shapes fall back to the default.
    def integer(key, default)
      value = @params[key]
      return default unless value.is_a?(String) || value.is_a?(Integer)

      (value.to_s[/\A\s*\d+/]&.to_i || default).clamp(0, INTEGER_MAX)
    end
  end
end
