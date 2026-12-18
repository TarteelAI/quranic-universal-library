module Search
  class Pattern
    GAP = /(\{[^{}]*\}\*?|\*)/
    Token = Struct.new(:kind, :regex, :like, :word_gap)
    # Word-gap counts are clamped to this. The longest ayah has 128 words, and PostgreSQL
    # rejects a repetition bound above 255.
    MAX_GAP = 128
    # Ruby gives up on a highlight or match regexp after this many seconds (Regexp::TimeoutError).
    REGEXP_TIMEOUT = 1.0

    def initialize(query, exact: false)
      @raw = query.to_s.strip
      @exact = exact
      parse
    end

    def blank?
      @tokens.none? { |token| token.kind == :literal }
    end

    def word_gap?
      @tokens.any?(&:word_gap)
    end

    def like
      body = @tokens.map { |token| token.kind == :literal ? token.like : '%' }.join
      "#{@anchor_start ? '' : '%'}#{body}#{@anchor_end ? '' : '%'}"
    end

    def sql_regex
      "#{@anchor_start ? '^' : ''}#{core}#{@anchor_end ? '$' : ''}"
    end

    def match_regexp
      @match_regexp ||= begin
        source = "#{@anchor_start ? '\\A' : ''}#{core}#{@anchor_end ? '\\z' : ''}"
        Regexp.new(source, Regexp::IGNORECASE, timeout: REGEXP_TIMEOUT)
      end
    end

    def highlight_regexp
      @highlight_regexp ||= Regexp.new(core_without_edge_gaps, Regexp::IGNORECASE, timeout: REGEXP_TIMEOUT)
    end

    def self.sql_escape(string)
      string.gsub(/[\\%_]/) { |char| "\\#{char}" }
    end

    private

    def core
      @tokens.map(&:regex).join
    end

    def core_without_edge_gaps
      tokens = @tokens.dup
      tokens.shift while tokens.first && tokens.first.kind == :gap
      tokens.pop while tokens.last && tokens.last.kind == :gap
      tokens.map(&:regex).join
    end

    def parse
      text = @raw
      @anchor_start = text.start_with?('^')
      text = text[1..] if @anchor_start
      @anchor_end = text.end_with?('$')
      text = text[0...-1] if @anchor_end

      @tokens = []
      text.split(GAP, -1).each_with_index do |piece, index|
        index.odd? ? add_gap(piece) : add_literal(piece)
      end
    end

    def add_literal(piece)
      literal = transform(piece.strip)
      return if literal.empty?

      @tokens << Token.new(:literal, Regexp.escape(literal), self.class.sql_escape(literal), false)
    end

    def add_gap(token)
      if token == '*'
        @tokens << Token.new(:gap, '.*?', '%', false)
      else
        spec = token[1...token.index('}')]

        @tokens << Token.new(:gap, "\\s+(?:\\S+\\s+)#{bound(spec)}", nil, true)
      end
    end

    # "{N}", "{>=N}", "{>N}", "{<=N}", "{<N}" or "{M,N}"; anything else is any number of words.
    def bound(spec)
      match = /\A(>=|>|<=|<)?(\d+)(?:,(\d+))?\z/.match(spec.to_s.strip)
      return '*' if match.nil? || (match[1] && match[3])

      operator, low, high = match.captures
      return range(low, high) if high

      count = low.to_i
      case operator
      when '>=' then "{#{gap_count(count)},}"
      when '>'  then "{#{gap_count(count + 1)},}"
      when '<=' then "{0,#{gap_count(count)}}"
      when '<'  then "{0,#{gap_count(count - 1)}}"
      else "{#{gap_count(count)}}"
      end
    end

    # An inverted range ({5,2}) is put in order.
    def range(low, high)
      "{#{[gap_count(low), gap_count(high)].minmax.join(',')}}"
    end

    def gap_count(value)
      value.to_i.clamp(0, MAX_GAP)
    end

    def transform(segment)
      @exact ? segment : ArabicNormalizer.normalize(segment)
    end
  end
end
