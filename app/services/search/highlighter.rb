require 'cgi'

module Search
  module Highlighter
    module_function

    def highlight(text, query, exact: false)
      text = text.to_s
      render(text, match_ranges(text, query, exact))
    end

    def highlight_contained(text, query, exact: false)
      text = text.to_s
      render(text, contained_ranges(text, query, exact))
    end

    # The text cut into [part, matched] pairs. `across` marks the passage the query covers.
    # Pass the query's Pattern to compile it once for a page of ayahs.
    def segments(text, query, exact: false, across: false, pattern: nil)
      text = text.to_s
      ranges = across ? contained_ranges(text, query, exact) : match_ranges(text, query, exact, pattern)
      split(text, ranges)
    end

    def match_ranges(text, query, exact, pattern = nil)
      pattern ||= Pattern.new(query, exact: exact)
      return [] if pattern.blank?

      exact ? raw_ranges(text, pattern) : normalized_ranges(text, pattern)
    end

    def contained_ranges(text, query, exact)
      normalized_query = (exact ? query.to_s : ArabicNormalizer.normalize(query.to_s)).strip
      return [] if normalized_query.empty?

      if exact
        normalized_text = text
        map = text.each_char.each_with_index.map { |_char, index| [index, index + 1] }
      else
        normalized_text, map = ArabicNormalizer.normalize_with_map(text)
      end

      range = contained_range(normalized_text, normalized_query)
      range ? [[map[range[0]][0], map[range[1] - 1][0] + 1]] : []
    end

    def contained_range(normalized_text, normalized_query)
      tokens = []
      normalized_text.scan(/\S+/) { tokens << [Regexp.last_match.begin(0), Regexp.last_match.end(0)] }
      return nil if tokens.empty?

      count = tokens.length

      prefix = 0
      (1..count).each do |k|
        break unless normalized_query.include?(normalized_text[tokens[0][0]...tokens[k - 1][1]])

        prefix = k
      end

      suffix = 0
      (1..count).each do |k|
        break unless normalized_query.include?(normalized_text[tokens[count - k][0]...tokens[count - 1][1]])

        suffix = k
      end

      candidates = []
      candidates << [tokens[0][0], tokens[prefix - 1][1]] if prefix.positive?
      candidates << [tokens[count - suffix][0], tokens[count - 1][1]] if suffix.positive?
      candidates.max_by { |start, finish| finish - start }
    end

    def raw_ranges(text, pattern)
      regexp = pattern.highlight_regexp
      ranges = []
      cursor = 0
      while (match = regexp.match(text, cursor))
        break if match.end(0) == match.begin(0)

        ranges << [match.begin(0), match.end(0)]
        cursor = match.end(0)
      end
      ranges
    end

    def normalized_ranges(text, pattern)
      regexp = pattern.highlight_regexp
      normalized_text, map = ArabicNormalizer.normalize_with_map(text)

      ranges = []
      cursor = 0
      while (match = regexp.match(normalized_text, cursor))
        break if match.end(0) == match.begin(0)

        last = match.end(0) - 1
        ranges << [map[match.begin(0)][0], map[last][0] + 1]
        cursor = match.end(0)
      end
      ranges
    end

    def render(text, ranges)
      split(text, ranges).map do |part, matched|
        matched ? "<mark>#{CGI.escapeHTML(part)}</mark>" : CGI.escapeHTML(part)
      end.join
    end

    def split(text, ranges)
      parts = []
      cursor = 0
      ranges.each do |start, finish|
        parts << [text[cursor...start], false] if start > cursor
        parts << [text[start...finish], true]
        cursor = finish
      end
      parts << [text[cursor..], false] if cursor < text.length
      parts
    end
  end
end
