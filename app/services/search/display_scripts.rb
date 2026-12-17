# frozen_string_literal: true

module Search
  # The scripts the Quran search shows its ayahs in: the text column, its label, and the font that
  # draws it (a Fonts::UrlResolver code; nil draws it in the page's Arabic fallback).
  module DisplayScripts
    Script = Data.define(:column, :label, :font)

    ALL = [
      Script.new('text_qpc_hafs', 'QPC Hafs', 'qpc-hafs'),
      Script.new('text_uthmani', 'Uthmani (Me Quran)', 'me_quran'),
      Script.new('text_uthmani_simple', 'Uthmani (Simple)', 'me_quran'),
      Script.new('text_imlaei', 'Imlaei', 'qpc-hafs'),
      Script.new('text_imlaei_simple', 'Imlaei (Without tashkeel)', 'qpc-hafs'),
      Script.new('text_indopak', 'Indopak', 'indopak-nastaleeq'),
      Script.new('text_indopak_nastaleeq', 'Indopak Nastaleeq', 'indopak-nastaleeq'),
      Script.new('text_qpc_nastaleeq', 'QPC Nastaleeq', 'qpc-nastaleeq'),
      Script.new('text_qpc_nastaleeq_hafs', 'QPC Nastaleeq Hafs', 'qpc-nastaleeq'),
      Script.new('text_digital_khatt', 'Digital Khatt v2', 'digitalkhatt-v2'),
      Script.new('text_digital_khatt_v1', 'Digital Khatt v1', 'digitalkhatt'),
      Script.new('text_digital_khatt_indopak', 'Digital Khatt Indopak', 'digitalkhatt-indopak'),
    ].freeze
    BY_COLUMN = ALL.index_by(&:column).freeze
    DEFAULT = ALL.first

    # The script a request names, else the default.
    def self.find(column)
      BY_COLUMN.fetch(column.to_s, DEFAULT)
    end

    def self.label(column)
      BY_COLUMN[column]&.label || column
    end
  end
end
