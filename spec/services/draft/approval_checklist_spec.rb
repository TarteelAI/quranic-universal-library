# frozen_string_literal: true

require 'clone_helper'

RSpec.describe Draft::ApprovalChecklist do
  let(:template) { 'This update changed {ayahs}.' }

  it 'names the changed ayahs when the stats hold every one of them' do
    stats = { updated: 2, created: 1, unchanged: 9, verse_keys: ['2:255', '3:18', '4:1'] }

    expect(described_class.changelog_text(template, stats)).to eq('This update changed 3 ayahs: 2:255, 3:18, and 4:1.')
  end

  it 'gives only the count when there are more changed ayahs than the stats name' do
    stats = { updated: 212, created: 0, unchanged: 6024, verse_keys: (1..20).map { |n| "2:#{n}" } }

    expect(described_class.changelog_text(template, stats)).to eq('This update changed 212 ayahs.')
  end

  it 'counts one ayah in the singular' do
    stats = { updated: 1, created: 0, unchanged: 0, verse_keys: ['1:1'] }

    expect(described_class.changelog_text(template, stats)).to eq('This update changed 1 ayah: 1:1.')
  end
end
