require 'test_helper'

module Pagy
  module Backend; end
end unless defined?(Pagy::Backend)

module Arel
  def self.sql(value) = value
end unless defined?(Arel)

# Just enough of an ActiveRecord relation to evaluate the finder's conditions
# against in-memory tafsir rows.
class FakeTafsirRelation
  SQL_CONDITION = /\A\s*(\w+)\s*(<=|>=|=)\s*\?\s*\z/

  attr_reader :records

  def initialize(records)
    @records = records
  end

  def where(conditions, *binds)
    kept = records.select do |record|
      conditions.is_a?(Hash) ? match_hash?(record, conditions) : match_sql?(record, conditions, binds)
    end
    FakeTafsirRelation.new(kept)
  end

  def or(other)
    FakeTafsirRelation.new(records | other.records)
  end

  def order(*) = self

  private

  def match_hash?(record, conditions)
    conditions.all? do |column, expected|
      value = record.public_send(column)
      expected.is_a?(Array) ? expected.include?(value) : expected === value
    end
  end

  def match_sql?(record, sql, binds)
    sql.split(/\s+AND\s+/i).zip(binds).all? do |clause, bind|
      column, operator = SQL_CONDITION.match(clause).captures
      record.public_send(column).public_send(operator == '=' ? :== : operator, bind)
    end
  end
end

unless Object.const_defined?(:Tafsir)
  class ::Tafsir
    class << self
      attr_accessor :records

      def where(*args) = FakeTafsirRelation.new(records || []).where(*args)
      def none = FakeTafsirRelation.new([])
    end
  end
end

require_relative '../../../app/finders/base_finder'
require_relative '../../../app/finders/v1/tafsir_finder'

class TafsirFinderTest < Minitest::Test
  Row = Struct.new(:id, :resource_content_id, :start_verse_id, :end_verse_id, :archived, keyword_init: true)

  def setup
    ::Tafsir.records = [
      Row.new(id: 1, resource_content_id: 169, start_verse_id: 1, end_verse_id: 1, archived: false),
      Row.new(id: 2, resource_content_id: 169, start_verse_id: 2, end_verse_id: 7, archived: false),
      Row.new(id: 3, resource_content_id: 169, start_verse_id: 8, end_verse_id: 10, archived: false),
      Row.new(id: 4, resource_content_id: 169, start_verse_id: 6231, end_verse_id: 6236, archived: false),
      Row.new(id: 5, resource_content_id: 170, start_verse_id: 6236, end_verse_id: 6236, archived: false),
      Row.new(id: 6, resource_content_id: 169, start_verse_id: 1, end_verse_id: 1, archived: true)
    ]
    @finder = V1::TafsirFinder.new(resource_content_id: 169)
  end

  def teardown
    ::Tafsir.records = nil
  end

  # ayah_keys=1:1,114:6 asks for two ayahs, not every tafsir between them.
  def test_non_contiguous_ayahs_only_return_tafsirs_covering_them
    assert_equal [1, 4], ids_for([1, 6236])
  end

  def test_tafsir_group_is_returned_when_it_covers_a_requested_ayah
    assert_equal [2, 3], ids_for([4, 5, 9])
  end

  def test_contiguous_range_returns_every_overlapping_group
    assert_equal [1, 2, 3], ids_for((1..8).to_a)
  end

  private

  def ids_for(verse_ids)
    @finder.for_ayahs(verse_ids).records.map(&:id).sort
  end
end
