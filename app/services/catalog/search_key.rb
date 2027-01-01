# frozen_string_literal: true

module Catalog
  # The forgiving search key of Latin text, used beside Catalog::TextKey and only by the catalog
  # search: two spellings of one transliterated name give the same key. Apostrophes join their
  # word, articles drop ("al-Afasy", "Ash-Shatri"), doubled letters become one, and the spellings
  # of a long vowel fold ("Doori", "Douri" and "Duri"; "Khaleel" and "Khalil"). Text in other
  # scripts keeps its TextKey. TextKey itself does not change, since samples and sorting use it.
  module SearchKey
    APOSTROPHES = /['’‘`´ʿʾʼʻ]/
    ARTICLES = /\b(?:al|el|ad|adh|an|ar|as|ash|at|ath|az) (?=\p{L})/
    # An article written onto its name ("Alafasy"). Short words ("Aliyu") keep theirs.
    JOINED_ARTICLE = /\Aal(?=\p{L}{4,}\z)/
    MUHAMMAD = /\bm[uo]h?am+[aei]d\b/

    module_function

    def call(text)
      fold(TextKey.call(text.to_s.gsub(APOSTROPHES, '')))
    end

    def fold(key)
      key.gsub(ARTICLES, '').gsub(MUHAMMAD, 'muhamad')
        .gsub(/oo|ou/, 'u').gsub('ee', 'i').gsub(/y\b/, 'i')
        .gsub(/([a-z])\1/, '\1')
    end

    # The words of a query. Each is every form it may have in the indexed text: as typed, folded
    # and, for a word that may carry its article, without it.
    def words(query)
      typed = query.to_s.gsub(APOSTROPHES, '')
      TextKey.call(typed).gsub(ARTICLES, '').split.map do |word|
        [word, fold(word), fold(word.sub(JOINED_ARTICLE, ''))].uniq
      end
    end
  end
end
