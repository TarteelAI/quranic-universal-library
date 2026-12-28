# frozen_string_literal: true

require 'clone_helper'

# A new request waits for review before it is on the public list (ResourceRequest.visible); until
# then only its sender sees it (ResourceRequest.awaiting_review).
RSpec.describe ResourceRequest do
  def create_request(**fields)
    described_class.create!(title: 'Spec request', description: 'For a study app.', resource_type: 'tafsir', **fields)
  end

  it 'starts unreviewed' do
    expect(create_request.reviewed).to be(false)
  end

  it 'lists only reviewed requests that are not hidden, and keeps the others apart' do
    listed = create_request(reviewed: true)
    pending = create_request
    hidden = create_request(reviewed: true, hidden: true)
    hidden_pending = create_request(hidden: true)

    requests = described_class.where(id: [listed, pending, hidden, hidden_pending])
    expect(requests.visible).to contain_exactly(listed)
    expect(requests.awaiting_review).to contain_exactly(pending)
  end
end
