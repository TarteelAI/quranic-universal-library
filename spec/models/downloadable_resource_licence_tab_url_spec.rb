# frozen_string_literal: true

require 'clone_helper'

RSpec.describe DownloadableResource do
  describe '#licence_tab_url' do
    it 'links the Licence tab on the production host by slug, or by id without one' do
      resource = described_class.new(id: 42, resource_type: 'translation', slug: 'clear-quran')
      expect(resource.licence_tab_url).to eq("#{SeoHelper::HOST}/resources/translation/clear-quran?tab=licence")

      resource.slug = ''
      expect(resource.licence_tab_url).to eq("#{SeoHelper::HOST}/resources/translation/42?tab=licence")
    end
  end
end
