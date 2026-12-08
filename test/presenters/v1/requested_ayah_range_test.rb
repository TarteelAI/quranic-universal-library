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
require_relative '../../../app/presenters/v1/audio/segment_presenter'

class RequestedAyahRangeTest < Minitest::Test
  # Records the arguments the presenters hand to their finder.
  class FakeFinder
    attr_reader :args

    def verses(**args) = record(args)
    def ayah_segments(**args) = record(args)
    def surah_segments(**args) = record(args)
    def pagination; end

    private

    def record(args)
      @args = args
      []
    end
  end

  class Lookahead
    def initialize(params) = @params = params
    def selects?(key) = @params.key?(key)
  end

  def build(presenter_class, params)
    presenter = presenter_class.allocate
    presenter.instance_variable_set(:@params, params)
    presenter.instance_variable_set(:@lookahead, Lookahead.new(params))
    finder = FakeFinder.new
    presenter.define_singleton_method(:finder) { finder }
    [presenter, finder]
  end

  def verses_range(params)
    presenter, finder = build(V1::VersePresenter, { id: '2', filter: 'by_chapter' }.merge(params))
    presenter.verses
    finder.args[:range]
  end

  def segments_range(action, params)
    presenter, finder = build(V1::Audio::SegmentPresenter, { recitation_id: '1', surah: '2' }.merge(params))
    presenter.public_send(action)
    finder.args[:ayah_range]
  end

  # from=1 used to load ayahs 1..11: a full page plus a second page with a
  # single ayah.
  def test_from_without_to_covers_one_page_of_ayahs
    assert_equal [1, 10], verses_range(from: '1')
    assert_equal [5, 14], verses_range(from: '5')
    assert_equal [1, 10], segments_range(:ayah_segments, from: '1')
    assert_equal [3, 7], segments_range(:surah_segments, from: '3', per_page: '5')
  end

  def test_explicit_to_is_kept
    assert_equal [5, 8], verses_range(from: '5', to: '8')
    assert_equal [5, 8], segments_range(:ayah_segments, from: '5', to: '8')
  end

  def test_no_from_means_no_range
    assert_nil verses_range({})
    assert_nil segments_range(:surah_segments, {})
  end
end
