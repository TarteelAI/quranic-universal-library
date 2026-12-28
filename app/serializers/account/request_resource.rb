# frozen_string_literal: true

module Account
  # A resource request the user sent, with its status, whether it is reviewed and its votes.
  class RequestResource < ApplicationResource
    typelize id: :number, title: :string, status: [:string, { enum: ResourceRequest::STATUSES.keys }],
             status_label: :string, reviewed: :boolean, votes: :number, date: :string
    attributes :id, :title, :status, :status_label, :reviewed, :votes, :date
  end
end
