# frozen_string_literal: true

require 'minitest/autorun'
require 'tmpdir'
require_relative '../../../lib/qiraat/data_path'

class QiraatDataPathTest < Minitest::Test
  DataPath = Qiraat::DataPath

  def test_unset_or_blank_means_upstream
    assert_nil DataPath.base({})
    assert_nil DataPath.base({ 'QIRAT_DATA_PATH' => '  ' })
    assert_nil DataPath.location('quran-text', 'data/catalog.json', {})
    assert_equal false, DataPath.remote?({})
  end

  def test_url_base_escapes_each_segment
    env = { 'QIRAT_DATA_PATH' => 'https://cdn.example.test/qul/data/' }
    assert DataPath.remote?(env)
    assert_equal 'https://cdn.example.test/qul/data/kfgqpc-resources/quran-dev/UthmanicHafs_v2-0%20data/hafsData_v2-0.csv',
                 DataPath.location('kfgqpc-resources', 'quran-dev/UthmanicHafs_v2-0 data/hafsData_v2-0.csv', env)
  end

  def test_local_base_joins_paths
    env = { 'QIRAT_DATA_PATH' => '/srv/qiraat-data' }
    assert_equal false, DataPath.remote?(env)
    assert_equal '/srv/qiraat-data/pdf/warsh.pdf', DataPath.location('pdf', 'warsh.pdf', env)
  end

  def test_copy_from_a_local_file
    Dir.mktmpdir do |dir|
      src = File.join(dir, 'src.txt')
      File.write(src, 'abc')
      dest = File.join(dir, 'a', 'b', 'dest.txt')
      DataPath.copy(src, dest)
      assert_equal 'abc', File.read(dest)
      assert_equal false, File.exist?("#{dest}.part")
    end
  end
end
