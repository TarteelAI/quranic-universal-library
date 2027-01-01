# frozen_string_literal: true

module Previews
  # The riwayah a recording is in, as far as anyone recorded it, and whether the text shown beside
  # recordings, which is the Hafs text, may stand beside this one (`hafs`). Every player asks here.
  #
  # Only a recording known to be in another riwayah loses the text. A blank riwayah (`name` nil) keeps
  # it, and is never named Hafs.
  RecordingRiwayah = Data.define(:name, :hafs) do
    # `recitation` is the Recitation or Audio::Recitation row that plays.
    def self.of(recitation)
      riwayah = recitation.riwayah
      return new(name: riwayah.name, hafs: HafsRiwayah.row?(riwayah)) if riwayah

      new(name: nil, hafs: recitation.try(:section)&.name != Recitation::NON_HAFS_SECTION)
    end
  end
end
