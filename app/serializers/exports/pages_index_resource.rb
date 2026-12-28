# frozen_string_literal: true

module Exports
  # Props of /exports (Exports::PagesController#index): what each export page's form chooses from.
  class PagesIndexResource < ApplicationResource
    typelize word_scripts: 'Array<{ value: string; label: string }>',
             ayah_scripts: 'Array<{ value: string; label: string }>',
             mushafs: 'Array<{ id: number; name: string; pagesCount: number }>',
             outline_fonts: 'string[]'
    attribute(:word_scripts) { |page| PagesIndexResource.scripts(page[:word_scripts]) }
    attribute(:ayah_scripts) { |page| PagesIndexResource.scripts(page[:ayah_scripts]) }
    attribute(:mushafs) do |page|
      page[:mushafs].map { |id, name, pages| { id:, name: name.to_s, pagesCount: pages.to_i } }
    end
    attribute(:outline_fonts) { Options::OUTLINE_FONTS }

    def self.scripts(scripts)
      scripts.map { |script| { value: script.value, label: script.label } }
    end
  end
end
