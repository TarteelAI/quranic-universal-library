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
require_relative '../../../app/presenters/v1/audio/segment_presenter'

class AyahSegmentsTest < Minitest::Test
  # Stands in for V1::SegmentFinder, which needs the database.
  class FakeFinder
    attr_reader :calls

    def initialize(segments)
      @segments = segments
      @calls = 0
    end

    def ayah_segments(**)
      @calls += 1
      @segments
    end

    def pagination; end
  end

  class NoLookahead
    def selects?(*) = false
  end

  def presenter_for(recitation:, chapter: '1', segments: [], audio_files: false, checks: [])
    presenter = V1::Audio::SegmentPresenter.allocate
    presenter.instance_variable_set(:@params, { recitation_id: recitation, surah: chapter })
    presenter.instance_variable_set(:@lookahead, NoLookahead.new)
    finder = FakeFinder.new(segments)
    presenter.define_singleton_method(:finder) { finder }
    presenter.define_singleton_method(:ayah_audio_files?) do
      checks << [recitation_id, chapter_id]
      audio_files
    end
    presenter
  end

  # /audio/ayah_segments/999999?surah=1 answered 200 with "segments":{} and a
  # total_count of 7, while /audio/surah_segments/999999?surah=1 answers 404.
  def test_unknown_recitation_is_not_found
    error = assert_raises(Api::RecordNotFound) do
      presenter_for(recitation: '999999').ayah_segments
    end

    assert_equal 'No ayah audio files found for recitation 999999 and chapter 1.', error.message
  end

  def test_segments_are_returned_without_an_extra_query
    checks = []
    segments = [:segment_1_1, :segment_1_2]

    assert_equal segments, presenter_for(recitation: '1', segments: segments, checks: checks).ayah_segments
    assert_empty checks
  end

  # A `from` past the last ayah loads nothing for a recitation that has the
  # chapter. That is an empty page, not a missing recitation.
  def test_an_empty_page_of_a_known_recitation_is_fine
    checks = []

    assert_equal [], presenter_for(recitation: '1', audio_files: true, checks: checks).ayah_segments
    assert_equal [['1', 1]], checks
  end

  def test_an_invalid_chapter_is_still_reported_first
    error = assert_raises(Api::RecordNotFound) do
      presenter_for(recitation: '999999', chapter: '115').ayah_segments
    end

    assert_includes error.message, '115 Chapter ID or slug is invalid'
  end
end
