require 'minitest/autorun'
require 'active_support/core_ext/object/blank'

module Pagy
  module Backend; end
end unless defined?(Pagy::Backend)

module ActiveRecord
  class RecordNotFound < StandardError; end
end unless defined?(ActiveRecord::RecordNotFound)

module Api; end
require_relative '../../../lib/api/record_not_found'
require_relative '../../../app/presenters/application_presenter'
require_relative '../../../app/presenters/v1/api_presenter'
require_relative '../../../app/presenters/v1/verse_presenter'

class VersesChapterTest < Minitest::Test
  # Records the filters VersePresenter#verses hands to the finder.
  class FakeFinder
    attr_reader :filters

    def verses(**filters)
      @filters = filters
      []
    end

    def pagination; end
  end

  class NoLookahead
    def selects?(*) = false
  end

  # Stands in for Chapter.find_using_slug, which needs the database. Its
  # find_by(id:) fallback casts "1abc" to 1, which is why /chapters/1abc
  # answers with chapter 1.
  SLUGS = { 'al-fatihah' => 1, 'yasin' => 36, '1abc' => 1 }.freeze

  def verses_for(chapter, slug_lookups: [])
    presenter = V1::VersePresenter.allocate
    presenter.instance_variable_set(:@params, { id: chapter, filter: 'by_chapter' })
    presenter.instance_variable_set(:@lookahead, NoLookahead.new)
    finder = FakeFinder.new
    presenter.define_singleton_method(:finder) { finder }
    presenter.define_singleton_method(:find_chapter_id_by_slug) do |slug|
      slug_lookups << slug
      SLUGS[slug]
    end
    presenter.verses
    finder.filters
  end

  def test_loads_a_valid_chapter
    assert_equal 1, verses_for('1')[:filter_id]
    assert_equal 114, verses_for('114')[:filter_id]
    assert_equal 2, verses_for(' 2 ')[:filter_id]
    assert_equal 'by_chapter', verses_for('1')[:filter]
  end

  # /chapters/al-fatihah answers with the chapter, but /chapters/al-fatihah/verses
  # passed "al-fatihah".to_i (0) to the finder and answered with no verses.
  def test_loads_a_chapter_by_slug
    assert_equal 1, verses_for('al-fatihah')[:filter_id]
    assert_equal 36, verses_for('yasin')[:filter_id]
  end

  # /chapters/1abc and /chapters/1abc/verses both answer with chapter 1 today.
  # "1abc" isn't a plain number, so it must reach the same lookup /chapters/:id
  # uses instead of being rejected up front.
  def test_other_values_go_to_the_same_lookup_as_chapters_show
    lookups = []
    assert_equal 1, verses_for('1abc', slug_lookups: lookups)[:filter_id]
    assert_equal ['1abc'], lookups
  end

  def test_numbers_do_not_query_the_slugs
    lookups = []
    verses_for('2', slug_lookups: lookups)
    assert_raises(Api::RecordNotFound) { verses_for('115', slug_lookups: lookups) }
    assert_empty lookups
  end

  # /chapters/115/verses answered 200 with an empty list, while /chapters/115
  # answers 404 with this message.
  def test_rejects_an_invalid_chapter
    %w[0 115 200 -5 abc not-a-surah].each do |value|
      error = assert_raises(Api::RecordNotFound, "expected #{value.inspect} to be rejected") do
        verses_for(value)
      end
      assert_includes error.message, "#{value} Chapter ID or slug is invalid"
    end
  end
end
