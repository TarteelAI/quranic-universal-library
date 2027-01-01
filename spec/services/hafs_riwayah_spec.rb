# frozen_string_literal: true

require 'clone_helper'

RSpec.describe HafsRiwayah do
  let(:hafs) { Riwayah.find_by(slug: 'hafs') || Riwayah.find_by!(name: 'Hafs') }
  let(:warsh) { Riwayah.find_by(slug: 'warsh') || Riwayah.find_by!(name: 'Warsh') }

  it 'is the row with the slug, whatever its name' do
    hafs.update_columns(slug: 'hafs', name: "Hafs 'an 'Asim")
    warsh.update_columns(slug: 'warsh')

    expect(described_class.row_name).to eq("Hafs 'an 'Asim")
    expect([hafs, warsh].map { |riwayah| described_class.row?(riwayah) }).to eq([true, false])
  end

  it 'is the row with the old name where no row has a slug' do
    Riwayah.update_all(slug: nil)
    hafs.reload.update_columns(name: 'Hafs')

    expect(described_class.row_name).to eq('Hafs')
    expect([hafs, warsh.reload].map { |riwayah| described_class.row?(riwayah) }).to eq([true, false])
  end
end
