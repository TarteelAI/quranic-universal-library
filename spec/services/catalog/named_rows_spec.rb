# frozen_string_literal: true

require 'clone_helper'

# On made-up names: no database.
RSpec.describe Catalog::NamedRows do
  let(:rows) do
    described_class.new(reciter: { 1 => 'Al-Husary', 2 => 'Al Husary ', 3 => 'Warsh', 4 => 'Same', 5 => 'Same' })
  end

  it 'finds the row of a name however it is written' do
    expect(rows.find(:reciter, 'wársh')).to eq([[3, 'Warsh']])
    expect(rows.find(:reciter, 'Nobody')).to eq([])
    expect(rows.find(:reciter, ' - ')).to eq([])
  end

  it 'takes the row of exactly this name over those it resembles, and returns all when none is' do
    expect(rows.find(:reciter, 'Al Husary')).to eq([[2, 'Al Husary']])
    expect(rows.find(:reciter, 'al husary').map(&:first)).to eq([1, 2])
    expect(rows.find(:reciter, 'Same').map(&:first)).to eq([4, 5])
  end
end
