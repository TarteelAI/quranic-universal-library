# frozen_string_literal: true

require 'clone_helper'

RSpec.describe Content::AccountDeletionFaq do
  it 'adds the entry once, published, after the last numbered entry' do
    Faq.where(question: described_class::QUESTION).delete_all
    last = Faq.maximum(:position).to_i

    faq = described_class.add
    expect(faq).to have_attributes(published: true, position: last + 1)
    expect(Faq.published).to include(faq)

    faq.update!(answer: '<p>Edited</p>')
    expect(described_class.add).to be_nil
    expect(Faq.where(question: described_class::QUESTION).pluck(:answer)).to eq(['<p>Edited</p>'])
  end

  it 'shows on the FAQ page', type: :request, page_groups: ['content'] do
    described_class.add
    host! 'localhost'
    get '/faq'
    expect(response.body).to include(described_class::QUESTION)
  end
end
