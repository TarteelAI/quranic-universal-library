# frozen_string_literal: true

module Exports
  # Props of /exports/mushaf_page (Exports::PagesController#mushaf_page): one page and the look
  # options.
  class PagesMushafPageResource < ApplicationResource
    typelize file_name: :string, css_class: :string, page_number: :number,
             outline_font: [:string, { nullable: true, enum: Options::OUTLINE_FONTS }]
    attributes :file_name, :css_class, :page_number, :outline_font

    typelize color: [:string, { nullable: true }], padding: :number
    attributes :color, :padding

    one :pages, resource: MushafPagesResource
  end
end
