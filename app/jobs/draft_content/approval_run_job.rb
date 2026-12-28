# frozen_string_literal: true

module DraftContent
  # Approves a resource's drafts and runs the follow-up steps of the Approve popup
  # (Draft::ApprovalRun). Never retried: a second run would email the downloaders again.
  class ApprovalRunJob < ApplicationJob
    sidekiq_options retry: 0, backtrace: true

    def perform(resource_content_id, user_id, options = {})
      Draft::ApprovalRun.new(ResourceContent.find(resource_content_id), User.find(user_id), options).call
    end
  end
end
