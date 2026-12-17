# frozen_string_literal: true

module Exports
  # Props of /exports/images (Exports::PagesController#images): what the image tool's pickers
  # offer. The pictures are drawn in the browser from the export pages.
  class PagesImagesResource < ApplicationResource
    typelize kind: [:string, { enum: PagesController::KINDS }]
    attribute(:kind) { |page| page[:kind] }

    typelize word_scripts: 'Array<{ value: string; label: string }>',
             ayah_scripts: 'Array<{ value: string; label: string }>',
             mushafs: 'Array<{ id: number; name: string; pagesCount: number }>',
             outline_fonts: 'string[]',
             surahs: 'Array<{ id: number; name: string; words: number[] }>'
    attribute(:word_scripts) { |page| PagesIndexResource.scripts(page[:word_scripts]) }
    attribute(:ayah_scripts) { |page| PagesIndexResource.scripts(page[:ayah_scripts]) }
    attribute(:mushafs) do |page|
      page[:mushafs].map { |id, name, pages| { id:, name: name.to_s, pagesCount: pages.to_i } }
    end
    attribute(:outline_fonts) { Options::OUTLINE_FONTS }
    attribute(:surahs) { |page| page[:surahs] }
  end
end
