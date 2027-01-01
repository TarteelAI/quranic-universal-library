# frozen_string_literal: true

module Previews
  # The riwayah a recording is in, as far as anyone recorded it, and whether the text shown beside
  # recordings, which is the Hafs text, may stand beside this one (`hafs`). Every player asks here.
  #
  # Only a recording known to be in another riwayah loses the text. A blank riwayah (`name` nil) keeps
  # it, and is never named Hafs.
  RecordingRiwayah = Data.define(:name, :hafs) do
    # `recitation` is the Recitation or Audio::Recitation row that plays; `resource` its catalog entry,
    # where an editor may have recorded the riwayah (Catalog::Overrides), or nil. Either is enough to
    # say that it is not Hafs: several recitations can share one entry, which then speaks for another.
    def self.of(recitation, resource)
      row = recitation.riwayah
      other = resource&.catalog_other_riwayah || (row.name if row && !HafsRiwayah.row?(row))
      return new(name: other, hafs: false) if other

      name = resource&.catalog_riwayah || row&.name
      new(name:, hafs: name.present? || recitation.try(:section)&.name != Recitation::NON_HAFS_SECTION)
    end
  end
end
