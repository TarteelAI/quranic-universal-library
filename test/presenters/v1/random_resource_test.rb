# frozen_string_literal: true

require 'minitest/autorun'
require 'active_support/core_ext/object/blank'

unless defined?(Pagy::Backend)
  module Pagy
    module Backend; end
  end
end

unless defined?(ActiveRecord::RecordNotFound)
  module ActiveRecord
    class RecordNotFound < StandardError; end
  end
end

Object.const_set(:Verse, Class.new) unless Object.const_defined?(:Verse)

module Api; end
require_relative '../../../lib/api/record_not_found'
require_relative '../../../app/presenters/application_presenter'
require_relative '../../../app/presenters/v1/api_presenter'
require_relative '../../../app/presenters/v1/translation_presenter'
require_relative '../../../app/presenters/v1/tafsir_presenter'

class RandomResourceTest < Minitest::Test
  FakeVerse = Struct.new(:verse_key)

  # Stands in for the ActiveRecord relations: order/limit return self, first returns the record.
  class FakeRelation
    def initialize(record)
      @record = record
    end

    def order(*)
      self
    end

    def limit(*)
      self
    end

    def first
      @record
    end
  end

  def setup
    @verse_had_unscoped = Verse.singleton_class.method_defined?(:unscoped)
    @original_unscoped = Verse.method(:unscoped) if @verse_had_unscoped
    verses = FakeRelation.new(FakeVerse.new('1:1'))
    Verse.define_singleton_method(:unscoped) { verses }
  end

  def teardown
    if @verse_had_unscoped
      Verse.define_singleton_method(:unscoped, @original_unscoped)
    else
      Verse.singleton_class.send(:remove_method, :unscoped)
    end
  end

  def presenter(klass, finder_method, record)
    presenter = klass.allocate
    presenter.instance_variable_set(:@params, {})
    presenter.define_singleton_method(finder_method) { FakeRelation.new(record) }
    presenter
  end

  def test_random_translation_returns_the_picked_translation
    translation = Object.new
    p = presenter(V1::TranslationPresenter, :translations_for_ayah, translation)

    assert_same translation, p.random_translation
  end

  # language/resource_ids that match no translation (e.g. resource_ids=999999)
  # left the view calling methods on nil, answering with a 500.
  def test_random_translation_raises_not_found_when_nothing_matches
    p = presenter(V1::TranslationPresenter, :translations_for_ayah, nil)

    error = assert_raises(Api::RecordNotFound) { p.random_translation }
    assert_equal 'No translation found for the given filters.', error.message
  end

  def test_random_tafsir_returns_the_picked_tafsir
    tafsir = Object.new
    p = presenter(V1::TafsirPresenter, :tafsirs_for_ayah, tafsir)

    assert_same tafsir, p.random_tafsir
  end

  # A language without tafsirs (e.g. language=aa) answered with a 500.
  def test_random_tafsir_raises_not_found_when_nothing_matches
    p = presenter(V1::TafsirPresenter, :tafsirs_for_ayah, nil)

    error = assert_raises(Api::RecordNotFound) { p.random_tafsir }
    assert_equal 'No tafsir found for the given filters.', error.message
  end
end
