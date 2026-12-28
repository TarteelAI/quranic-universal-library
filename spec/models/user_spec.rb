# frozen_string_literal: true

require 'clone_helper'

RSpec.describe User do
  describe '#full_name' do
    it 'is the first and last name' do
      expect(described_class.new(first_name: 'Spec', last_name: 'Account').full_name).to eq('Spec Account')
    end
  end
end
