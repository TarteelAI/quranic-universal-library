# frozen_string_literal: true

require_relative '../../test_helper'
require_relative '../../../lib/api/per_page'

class ApiPerPageTest < Minitest::Test
  def per_page(value, max: 286)
    Api::PerPage.from(value, max: max)
  end

  def test_returns_the_size_asked_for
    # These came back as 15, 30, 27 and 58 while the size was computed as `n | 10`.
    assert_equal 5, per_page('5')
    assert_equal 20, per_page('20')
    assert_equal 25, per_page('25')
    assert_equal 50, per_page('50')
    assert_equal 1, per_page('1')
  end

  def test_missing_zero_or_not_a_number_means_the_default
    assert_equal 10, per_page(nil)
    assert_equal 10, per_page('')
    assert_equal 10, per_page('0')
    assert_equal 10, per_page('all')
  end

  def test_negative_counts_as_positive
    assert_equal 7, per_page('-7')
  end

  def test_cut_to_the_maximum
    assert_equal 286, per_page('1000')
    assert_equal 50, per_page('80', max: 50)
  end
end
