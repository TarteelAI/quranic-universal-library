# frozen_string_literal: true

module Previews
  # The preview of a recitation (Previews::Recitation): the audio files of one surah, its ayahs and
  # their words with their times. `highlights` says whether the ayahs carry times, so the player can
  # show the ayah being recited, and `timing` how fine the times are.
  class RecitationResource < ApplicationResource
    include RecitationFields

    typelize kind: [:string, { enum: ['recitation'] }]
    attribute(:kind) { 'recitation' }
    recitation_fields

    many :ayahs, resource: RecitationAyahResource
    many :surahs, resource: ScriptSurahResource
  end
end
