# frozen_string_literal: true

module Exports
  # Mushaf pages drawn for export (Exports::MushafPages), with the mushaf they belong to and the
  # mushafs to choose from.
  class MushafPagesResource < ApplicationResource
    typelize mushaf: '{ id: number; name: string; fontCode: string; pagesCount: number; linesPerPage: number }'
    attribute(:mushaf) do |pages|
      mushaf = pages.mushaf
      { id: mushaf.id, name: mushaf.name.to_s, fontCode: mushaf.default_font_name.to_s,
        pagesCount: mushaf.pages_count.to_i, linesPerPage: mushaf.lines_per_page.to_i, }
    end

    typelize rendering: [:string, { enum: ['font', 'image', 'none'] }], colour_palette: :boolean
    attribute(:rendering, &:rendering)
    attribute(:colour_palette, &:colour_palette?)

    many :pages, resource: PageResource

    many :fonts, resource: FontFilesResource

    typelize surah_header_font: { nullable: true }, surah_name_font: { nullable: true },
             bismillah_font: { nullable: true }
    one :surah_header_font, resource: FontFilesResource
    one :surah_name_font, resource: FontFilesResource
    one :bismillah_font, resource: FontFilesResource

    typelize mushafs: 'Array<{ id: number; name: string }>'
    attribute(:mushafs) do
      Mushaf.where(enabled: true).order(:id).pluck(:id, :name).map { |id, name| { id:, name: name.to_s } }
    end
  end
end
