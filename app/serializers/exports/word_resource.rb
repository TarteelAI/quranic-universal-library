# frozen_string_literal: true

module Exports
  # A word of an exported mushaf page (Exports::MushafPages::Word): what the old page put on its
  # `.char` span, which the export scripts read.
  class WordResource < ApplicationResource
    typelize id: :number, word_id: [:number, { nullable: true }], location: [:string, { nullable: true }],
             verse_key: [:string, { nullable: true }], position: :number, position_in_page: :number,
             char_type_name: :string, css_class: [:string, { nullable: true }], text: :string,
             image_url: [:string, { nullable: true }]
    attributes :id, :word_id, :location, :verse_key, :position, :position_in_page, :char_type_name, :css_class,
               :text, :image_url
  end
end
