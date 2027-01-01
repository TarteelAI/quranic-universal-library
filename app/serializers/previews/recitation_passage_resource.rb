# frozen_string_literal: true

module Previews
  # An ayah of the passage a recitation card plays (Previews::Recitation::Ayah): what its player
  # draws and lights, without the text in one piece. `letters` is the packed form of Audio::LetterTimings.
  class RecitationPassageResource < ApplicationResource
    typelize key: :string, track: [:number, { nullable: true }], from: [:number, { nullable: true }],
             to: [:number, { nullable: true }], words: [:string, { multi: true }],
             marker: [:string, { nullable: true }], times: 'Array<[number, number, number]>',
             letters: 'Array<Array<number | string>>'
    attributes :key, :track, :from, :to, :words, :marker, :times, :letters
  end
end
