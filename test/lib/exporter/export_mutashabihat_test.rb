# frozen_string_literal: true

require 'minitest/autorun'
require 'json'
require 'tmpdir'
require 'active_support/core_ext/object/blank'
require 'active_support/core_ext/object/to_param'
require 'active_support/core_ext/string/inflections'
require 'active_support/core_ext/string/filters'
require_relative '../../../lib/json_no_escape_html_state'
require_relative '../../../lib/exporter/base_exporter'
require_relative '../../../lib/exporter/export_mutashabihat'

class ExportMutashabihatTest < Minitest::Test
  PHRASES = {
    859 => {
      surahs: 2, ayahs: 2, count: 3,
      source: { key: '2:190', from: 1, to: 4 },
      ayah: { '2:190' => [[1, 4]], '3:13' => [[9, 12], [15, 18]] },
    },
    91 => {
      surahs: 1, ayahs: 2, count: 2,
      source: { key: '16:28', from: 17, to: 19 },
      ayah: { '16:28' => [[17, 19]], '16:32' => [[2, 4]] },
    },
  }.freeze

  # The phrases come from the database; here they are given.
  class FakeExporter < Exporter::ExportMutashabihat
    attr_writer :phrases

    protected

    def build_exported_phrases
      @phrases
    end

    # close_sqlite_table waits for Postgres
    def sleep(_seconds)
    end
  end

  def setup
    @dir = Dir.mktmpdir
  end

  def teardown
    FileUtils.remove_entry(@dir)
  end

  def exporter(phrases = PHRASES)
    FakeExporter.new(base_path: @dir).tap { |exporter| exporter.phrases = phrases }
  end

  def query(path, sql)
    db = SQLite3::Database.new(path)
    db.execute(sql)
  ensure
    db&.close
  end

  def test_returns_the_path_of_the_database
    assert_equal File.join(@dir, 'mutashabihat.db'), exporter.export_sqlite
  end

  def test_phrases_hold_the_source_range_and_the_counts
    path = exporter.export_sqlite

    assert_equal [[91, 16, 28, 17, 19, 1, 2, 2], [859, 2, 190, 1, 4, 2, 2, 3]],
                 query(path, <<~SQL.squish)
                   SELECT id, source_surah, source_ayah, source_word_from, source_word_to,
                          surahs_count, ayahs_count, occurrences
                   FROM phrases ORDER BY id
                 SQL
  end

  def test_each_place_is_a_row_even_twice_in_one_ayah
    path = exporter.export_sqlite

    assert_equal [[2, 190, 1, 4], [3, 13, 9, 12], [3, 13, 15, 18]],
                 query(path, 'SELECT surah, ayah, word_from, word_to FROM phrase_verses ' \
                             'WHERE phrase_id = 859 ORDER BY surah, ayah, word_from',)
  end

  def test_lookups_by_ayah_and_by_phrase_use_an_index
    path = exporter.export_sqlite

    ['surah = 2 AND ayah = 190', 'phrase_id = 859'].each do |condition|
      plan = query(path, "EXPLAIN QUERY PLAN SELECT * FROM phrase_verses WHERE #{condition}").flatten.last

      assert_match(/USING INDEX/, plan)
    end
  end

  def test_re_export_replaces_the_previous_rows
    exporter.export_sqlite
    path = exporter(PHRASES.slice(91)).export_sqlite

    assert_equal [[91]], query(path, 'SELECT id FROM phrases')
    assert_equal [[91]], query(path, 'SELECT DISTINCT phrase_id FROM phrase_verses')
  end

  def test_phrases_json_keeps_its_shape
    path = File.join(@dir, 'phrases.json')
    subject = exporter
    subject.send(:export_phrases_json, path)

    assert_equal JSON.parse(JSON.generate(PHRASES)), JSON.parse(File.read(path))
  end
end
