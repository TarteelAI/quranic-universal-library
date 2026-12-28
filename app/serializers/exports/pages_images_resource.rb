# frozen_string_literal: true

module Exports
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
      page[:mushafs].map { |mushaf| { id: mushaf.id, name: mushaf.name.to_s, pagesCount: mushaf.pages_count.to_i } }
    end
    attribute(:outline_fonts) { Options::OUTLINE_FONTS }
    attribute(:surahs) { |page| page[:surahs] }
  end
end
