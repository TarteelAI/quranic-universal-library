# frozen_string_literal: true

module Catalog
  # The phrases of a query that name a filter better than they match a text: "husary word timing"
  # means recitations with word timings (and finer) by Al-Husary. Only phrases whose fact every resource of the
  # type has are here (timing, granularity, lines): a style or riwayah is blank on many recitations,
  # so "warsh" filtered would hide the ones found by their name.
  #
  # Catalog::SearchQuery applies a phrase as a filter while that gives results, and searches it as
  # plain text otherwise. The page shows an applied one as a chip that takes it out of the query.
  module SearchPhrases
    # `text` is the phrase as the query's TextKey holds it; `facet` and `values` the filter it names;
    # `type` the one type it is about, if any ("gapless" is a word for audio).
    Phrase = Data.define(:text, :facet, :values, :type, :label)

    UNIT = '(?:timings?|timestamps?|segments?)'
    LETTERS = /\bletters? (?:level |by letter )?(?:(?:and )?words? )?(?:#{UNIT}|highlight\w*)\b|\bletter by letter\b/
    # Pattern, facet, values, then the type it is about and the chip's label where they are not the facet's own.
    # A recitation with letter timings has word timings too.
    RULES = [
      [LETTERS, :timing, ['letter'], 'recitation', 'Letter timings'],
      [/\bwords? (?:level |by word )?(?:#{UNIT}|highlight\w*)\b/, :timing, ['letter', 'word'], nil, 'Word timings'],
      [/\bayah (?:level |by ayah )?#{UNIT}\b/, :timing, ['ayah']],
      [/\b(?:with )?(?:timings?|timestamps?)\b/, :timing, ['letter', 'word', 'ayah'], nil, 'Has timings'],
      [/\b(?:word by word|wbw)\b/, :granularity, ['1_word']],
      [/\bgapless\b/, :granularity, ['1_chapter'], 'recitation', 'Gapless'],
      [/\bgapped\b/, :granularity, ['1_ayah'], 'recitation', 'Ayah by ayah clips'],
      [/\bsurah by surah\b/, :granularity, ['1_chapter']],
      [/\bayah by ayah\b/, :granularity, ['1_ayah']],
    ].freeze
    LINES = /\b(\d{1,2}) lines?\b/

    module_function

    # The phrases in a query, one for each facet, in the order of RULES.
    def in(query)
      text = TextKey.call(query)
      found = RULES.filter_map do |pattern, facet, values, type, label|
        match = text[pattern] or next
        text = without(text, match)
        phrase(match, facet, values, type, label)
      end
      lines = text[LINES, 1]
      found << phrase(text[LINES], :lines, [lines]) if lines
      found.uniq(&:facet)
    end

    def phrase(text, facet, values, type = nil, label = nil)
      label ||= values.map { |value| label_of(facet, value) }.join(' or ')
      Phrase.new(text:, facet:, values:, type:, label:)
    end

    def label_of(facet, value)
      case facet
      when :timing then Taxonomy.label(Taxonomy.timings, value)
      when :granularity then Taxonomy.label(Taxonomy.granularities, value)
      when :lines then "#{value} lines"
      end
    end

    # A query without the phrases: what the page searches when a chip is removed.
    def without(query, *phrases)
      phrases.reduce(TextKey.call(query)) { |text, phrase| text.sub(/\b#{Regexp.escape(phrase)}\b/, ' ') }.squish
    end
  end
end
