# frozen_string_literal: true

module Content
  # The discovery answers for coding agents, whatever QUL_PAGE_GROUPS says: /llms.txt
  # (Content::LlmsTxt) and the official agent skill at /skill/SKILL.md (config/agent/SKILL.md).
  class AgentController < EdgeCachedController
    SKILL = Rails.root.join('config', 'agent', 'SKILL.md')

    def llms_txt
      body = LlmsTxt.render(request.base_url)
      render plain: body, content_type: 'text/plain' if stale_for_everyone?(body)
    end

    def skill
      body = SKILL.read
      render plain: body, content_type: 'text/markdown' if stale_for_everyone?(body)
    end
  end
end
