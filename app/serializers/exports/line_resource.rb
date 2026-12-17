# frozen_string_literal: true

module Exports
  # A line of an exported mushaf page (Exports::MushafPages::Line): how it is laid out and the
  # ayahs on it.
  class LineResource < ApplicationResource
    typelize number: :number, centered: :boolean, surah_number: [:number, { nullable: true }], bismillah: :boolean
    attributes :number, :centered, :surah_number, :bismillah

    many :ayahs, resource: AyahResource
  end
end
