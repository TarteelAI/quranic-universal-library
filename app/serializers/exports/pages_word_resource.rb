# frozen_string_literal: true

module Exports
  # Props of /exports/word (Exports::PagesController#word): the word in the chosen script, the
  # scripts a word can be drawn in, and the look options.
  class PagesWordResource < ApplicationResource
    typelize key: :string, location: :string, previous_key: [:string, { nullable: true }],
             next_key: [:string, { nullable: true }]
    attribute(:key) { |page| page[:key] }
    attribute(:location) { |page| page[:word].location }
    attribute(:previous_key) { |page| PagesWordResource.neighbour(page[:word], -1) }
    attribute(:next_key) { |page| PagesWordResource.neighbour(page[:word], 1) }

    typelize file_name: :string, font_size: :number, css_class: :string, script: :string
    attributes :file_name, :font_size, :css_class, :script

    typelize color: [:string, { nullable: true }], max_width: :number, padding: :number
    attributes :color, :max_width, :padding

    typelize scripts: 'Array<{ value: string; label: string }>'
    attribute(:scripts) { |page| page[:scripts].map { |script| { value: script.value, label: script.label } } }

    one :text, resource: Ayahs::TextResource

    def self.neighbour(word, step)
      ::Word.unscoped.where(word_index: word.word_index + step).pick(:location)
    end
  end
end
