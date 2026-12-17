# frozen_string_literal: true

module Exports
  # The words of one ayah on a line of an exported mushaf page (Exports::MushafPages::Ayah).
  class AyahResource < ApplicationResource
    typelize verse_id: :number
    attributes :verse_id

    many :words, resource: WordResource
  end
end
