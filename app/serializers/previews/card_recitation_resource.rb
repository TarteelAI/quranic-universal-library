# frozen_string_literal: true

module Previews
  # A recitation on a card (Previews::Card): the tracks of its surah, one file for a surah
  # recitation or one per ayah for an ayah-by-ayah one, which the card plays in order, and the
  # surah's words with the times that light them.
  class CardRecitationResource < ApplicationResource
    include RecitationFields

    typelize kind: [:string, { enum: ['recitation'] }]
    attribute(:kind) { 'recitation' }
    recitation_fields

    many :passage, source: proc { ayahs }, resource: RecitationPassageResource
  end
end
