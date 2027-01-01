# frozen_string_literal: true

require 'clone_helper'

RSpec.describe Catalog::Overrides do
  def overrides(**meta)
    described_class.new([]).of(DownloadableResource.new(name: 'A recitation', meta_data: meta.stringify_keys))
  end

  it 'reads the reciter, style and riwayah an editor names, however the name is written' do
    reciter = Reciter.new(name: 'Zz Only Name').tap { |row| row.save!(validate: false) }

    expect(overrides(reciter: 'zz only-name', riwayah: 'WARSH'))
      .to eq(reciter: [reciter.id, 'Zz Only Name'], riwayah: 'Warsh')
    expect(overrides(reciter: 'Zz Nobody', riwayah: '')).to eq({})
  end

  it 'ignores a name several rows have, and says so in the log' do
    2.times { Reciter.new(name: 'Zz Same Name').save!(validate: false) }
    allow(Rails.logger).to receive(:warn)

    expect(overrides(reciter: 'Zz Same Name')).to eq({})
    expect(Rails.logger).to have_received(:warn).with(/reciter override ignored, 2 rows/)
  end
end
