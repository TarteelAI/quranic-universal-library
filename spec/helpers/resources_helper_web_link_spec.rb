# frozen_string_literal: true

require 'clone_helper'

RSpec.describe ResourcesHelper do
  let(:view) { ActionView::Base.empty.tap { |v| v.extend(described_class) } }

  describe '#web_link' do
    it 'links an http(s) URL in a new tab' do
      html = view.web_link(' https://example.test/licence ', 'Read the full licence')

      expect(html).to eq('<a target="_blank" rel="noopener" href="https://example.test/licence">' \
                         'Read the full licence</a>')
      expect(view.web_link('http://example.test')).to include('href="http://example.test"')
    end

    it 'gives any other value back as text' do
      ['javascript:alert(1)', 'data:text/html,x', 'example.test', ''].each do |url|
        expect(view.web_link(url)).to eq(url)
      end
      expect(view.web_link('javascript:alert(1)', 'Read')).to eq('Read')
    end
  end
end
