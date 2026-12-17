# frozen_string_literal: true

module Ayahs
  # The ayah in one script (Ayahs::Page::Text): plain text in a font, tajweed HTML (rule tags
  # only), glyphs drawn word by word in per-page fonts, or an image.
  class TextResource < ApplicationResource
    typelize script: :string, rendering: [:string, { enum: ['text', 'html', 'glyph', 'image'] }],
             text: [:string, { nullable: true }], image_url: [:string, { nullable: true }], colour_palette: :boolean
    attributes :script, :rendering, :colour_palette
    attribute(:text, &:text)
    attribute(:image_url, &:image_url)

    typelize glyphs: 'Array<{ text: string; font: string | null }>'
    attribute(:glyphs) { |text| text.glyphs.map(&:to_h) }

    many :fonts, resource: FontFilesResource
  end
end
