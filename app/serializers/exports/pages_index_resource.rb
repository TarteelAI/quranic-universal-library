# frozen_string_literal: true

module Exports
  class PagesIndexResource < ApplicationResource
    typelize word_scripts: 'Array<{ value: string; label: string }>',
             ayah_scripts: 'Array<{ value: string; label: string }>',
             mushafs: 'Array<{ id: number; name: string; pagesCount: number }>',
             outline_fonts: 'string[]'
    attribute(:word_scripts) { |page| PagesIndexResource.scripts(page[:word_scripts]) }
    attribute(:ayah_scripts) { |page| PagesIndexResource.scripts(page[:ayah_scripts]) }
    attribute(:mushafs) do |page|
      page[:mushafs].map { |mushaf| { id: mushaf.id, name: mushaf.name.to_s, pagesCount: mushaf.pages_count.to_i } }
    end
    attribute(:outline_fonts) { Options::OUTLINE_FONTS }

    typelize per_page_max: :number
    attribute(:per_page_max) { Options::PER_PAGE.max }

    def self.scripts(scripts)
      scripts.map { |script| { value: script.value, label: script.label } }
    end
  end
end
