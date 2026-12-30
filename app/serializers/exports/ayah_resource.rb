# frozen_string_literal: true

module Exports
  class AyahResource < ApplicationResource
    typelize verse_id: :number
    attributes :verse_id

    many :words, resource: WordResource
  end
end
