require_relative '../../test_helper'
require_relative '../../../lib/words_util'
require_relative '../../../lib/tajweed_rules'
require_relative '../../../lib/tajweed_annotation/letter_token'

class TajweedAnnotationLetterTokenTest < Minitest::Test
  FakeWord = Struct.new(:letter_tokens, :last_word?, :next_word) do
    def is_allah_word?
      false
    end
  end

  def letter_token(character, position, word, first: false, last: false, diacritics: [])
    token = TajweedAnnotation::LetterToken.new([character, *diacritics], position, position, word)
    token.mark_as_first_letter! if first
    token.mark_as_last_letter! if last
    token
  end

  def test_next_letter_token_returns_the_adjacent_letter
    word = FakeWord.new([], false, nil)
    tokens = %w[ن ف ق].each_with_index.map do |character, index|
      letter_token(character, index, word, first: index.zero?, last: index == 2)
    end
    word.letter_tokens.concat(tokens)

    assert_same tokens[1], tokens[0].send(:next_letter_token)
  end

  # 2:3:8 يُنفِقُونَ
  def test_noon_sakin_rule_goes_to_the_adjacent_letter
    word = FakeWord.new([], false, nil)
    word.letter_tokens.concat([
      letter_token("ي", 0, word, first: true, diacritics: ["\u064F"]),
      letter_token("ن", 1, word),
      letter_token("ف", 2, word, diacritics: ["\u0650"]),
      letter_token("ق", 3, word, last: true, diacritics: ["\u064F"])
    ])

    word.letter_tokens[1].process_rules

    assert_equal TajweedRules.new('new').index('ikhafa'), word.letter_tokens[2].rules[0]
    assert_empty word.letter_tokens[3].rules
  end

  def test_next_letter_token_skips_alif_sukun_when_requested
    word = FakeWord.new([], false, nil)
    tokens = [
      letter_token("ن", 0, word, first: true),
      letter_token("ا", 1, word, diacritics: [TajweedAnnotation::LetterToken::SUKUN]),
      letter_token("ف", 2, word, last: true)
    ]
    word.letter_tokens.concat(tokens)

    assert_same tokens[2], tokens[0].next_letter_token
    assert_nil tokens[0].next_letter_token(skip_alif_sukun: false)
  end

  def test_next_letter_token_moves_to_first_token_of_next_word
    first_word = FakeWord.new([], false, nil)
    second_word = FakeWord.new([], true, nil)
    first_word.next_word = second_word
    last = letter_token("ن", 0, first_word, first: true, last: true)
    adjacent = letter_token("ف", 0, second_word, first: true, last: true)
    first_word.letter_tokens << last
    second_word.letter_tokens << adjacent

    assert_same adjacent, last.next_letter_token
    assert_nil adjacent.next_letter_token
  end

  def test_skipping_final_alif_sukun_moves_to_next_word
    first_word = FakeWord.new([], false, nil)
    second_word = FakeWord.new([], true, nil)
    first_word.next_word = second_word
    last = letter_token("ن", 0, first_word, first: true, last: true)
    alif_sukun = letter_token("ا", 0, second_word, first: true, diacritics: [TajweedAnnotation::LetterToken::SUKUN])
    adjacent = letter_token("ف", 1, second_word, last: true)
    first_word.letter_tokens << last
    second_word.letter_tokens.concat([alif_sukun, adjacent])

    assert_same adjacent, last.next_letter_token
  end
end
