# frozen_string_literal: true

module Exports
  class PageResource < ApplicationResource
    typelize number: :number, font: [:string, { nullable: true }]
    attributes :number, :font

    many :lines, resource: LineResource
  end
end
