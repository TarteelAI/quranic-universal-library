# frozen_string_literal: true

# Which of the riwayat is Hafs: the one with the slug `hafs`, whatever it is called. In a database whose
# riwayat have no slugs yet (Qiraat::Seed::Riwayat gives them) it is the one with its old name, so
# nothing in Hafs is taken for another riwayah there.
module HafsRiwayah
  SLUG = 'hafs'
  LEGACY_NAME = 'Hafs'

  # The name of its row. `name` is that of the row with the slug, for a caller that has read it.
  def self.row_name(name = Riwayah.find_by(slug: SLUG)&.name)
    name.to_s.strip.presence || LEGACY_NAME
  end

  # Whether `riwayah`, a Riwayah, is Hafs.
  def self.row?(riwayah)
    riwayah.slug.present? ? riwayah.slug == SLUG : riwayah.name.to_s.strip == LEGACY_NAME
  end
end
