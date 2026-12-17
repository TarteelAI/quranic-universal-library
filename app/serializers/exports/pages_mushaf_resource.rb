# frozen_string_literal: true

module Exports
  # Props of /exports/mushaf (Exports::PagesController#mushaf): `perPage` pages of a mushaf, the
  # page of pages shown and how many there are, and the look options.
  class PagesMushafResource < ApplicationResource
    typelize file_name: :string, css_class: :string, page: :number, per_page: :number,
             page_count: :number, outline_font: [:string, { nullable: true, enum: Options::OUTLINE_FONTS }]
    attributes :file_name, :css_class, :page, :per_page, :page_count, :outline_font

    one :pages, resource: MushafPagesResource
  end
end
