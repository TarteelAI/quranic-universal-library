# frozen_string_literal: true

module Exports
  # What the export scripts read from a word's `.char` span.
  class WordResource < ApplicationResource
    typelize id: :number, word_id: [:number, { nullable: true }], location: [:string, { nullable: true }],
             verse_key: [:string, { nullable: true }], position: :number, position_in_page: :number,
             char_type_name: :string, css_class: [:string, { nullable: true }], text: :string,
             image_url: [:string, { nullable: true }]
    attributes :id, :word_id, :location, :verse_key, :position, :position_in_page, :char_type_name, :css_class,
               :text, :image_url
  end
end
