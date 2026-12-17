# frozen_string_literal: true

module Exports
  # Props of /exports/ayah (Exports::PagesController#ayah): the ayah in the chosen script, the
  # scripts, and the look options.
  class PagesAyahResource < ApplicationResource
    typelize key: :string, verse_key: :string, previous_key: [:string, { nullable: true }],
             next_key: [:string, { nullable: true }]
    attribute(:key) { |page| page[:key] }
    attribute(:verse_key) { |page| page[:verse].verse_key }
    attribute(:previous_key) { |page| PagesAyahResource.neighbour(page[:verse], -1) }
    attribute(:next_key) { |page| PagesAyahResource.neighbour(page[:verse], 1) }

    typelize file_name: :string, font_size: :number, css_class: :string, script: :string
    attributes :file_name, :font_size, :css_class, :script

    typelize color: [:string, { nullable: true }], max_width: :number, padding: :number
    attributes :color, :max_width, :padding

    typelize scripts: 'Array<{ value: string; label: string }>'
    attribute(:scripts) { |page| page[:scripts].map { |script| { value: script.value, label: script.label } } }

    one :text, resource: Ayahs::TextResource

    def self.neighbour(verse, step)
      Verse.where(verse_index: verse.verse_index + step).pick(:verse_key)
    end
  end
end
