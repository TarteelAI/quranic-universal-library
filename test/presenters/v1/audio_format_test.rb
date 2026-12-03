require 'minitest/autorun'
require 'active_support/core_ext/object/blank'

module Pagy
  module Backend; end
end unless defined?(Pagy::Backend)

require_relative '../../../app/presenters/application_presenter'
require_relative '../../../app/presenters/v1/api_presenter'
require_relative '../../../app/presenters/v1/audio/recitation_presenter'

class AudioFormatTest < Minitest::Test
  Recitation = Struct.new(:format)

  def audio_format(requested, available: 'mp3,opus')
    presenter = V1::Audio::RecitationPresenter.allocate
    presenter.instance_variable_set(:@params, { audio_format: requested })
    recitation = Recitation.new(available)
    presenter.define_singleton_method(:surah_recitation) { recitation }
    presenter.audio_format
  end

  def test_returns_an_available_format
    assert_equal 'opus', audio_format('opus')
    assert_equal 'mp3', audio_format('mp3')
  end

  def test_ignores_case_and_surrounding_spaces
    assert_equal 'opus', audio_format('OPUS')
    assert_equal 'opus', audio_format(' opus ')
    assert_equal 'opus', audio_format('opus', available: 'MP3, Opus')
  end

  # String#include? used to accept any substring of "mp3,opus", so these were
  # passed on to the audio URLs (".../p3/001.p3") and every URL returned a 404.
  def test_part_of_a_format_falls_back_to_mp3
    assert_equal 'mp3', audio_format('p3')
    assert_equal 'mp3', audio_format('3')
    assert_equal 'mp3', audio_format('op')
    assert_equal 'mp3', audio_format('3,o')
  end

  def test_unknown_or_missing_format_falls_back_to_mp3
    assert_equal 'mp3', audio_format('wav')
    assert_equal 'mp3', audio_format('')
    assert_equal 'mp3', audio_format(nil)
  end

  def test_recitation_without_formats_falls_back_to_mp3
    assert_equal 'mp3', audio_format('opus', available: nil)
    assert_equal 'mp3', audio_format('opus', available: '')
  end

  # Splitting "mp3,,opus" or ",mp3" leaves an empty entry, which a request
  # without audio_format would otherwise match.
  def test_empty_entries_in_the_stored_list_are_ignored
    assert_equal 'mp3', audio_format('', available: 'mp3,,opus')
    assert_equal 'mp3', audio_format(nil, available: 'mp3, ,opus')
    assert_equal 'mp3', audio_format('', available: ',mp3')
    assert_equal 'opus', audio_format('opus', available: 'mp3,,opus')
  end
end
