# frozen_string_literal: true

module Exports
  # One mushaf page of an export (Exports::MushafPages::Page): its text font and its lines.
  class PageResource < ApplicationResource
    typelize number: :number, font: [:string, { nullable: true }]
    attributes :number, :font

    many :lines, resource: LineResource
  end
end
