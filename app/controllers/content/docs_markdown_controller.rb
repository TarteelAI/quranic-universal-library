# frozen_string_literal: true

module Content
  # /docs/:key.md, and /docs/:key asking for text/markdown (Content::DocsMarkdown): a docs
  # page's Markdown as written, for agents, whatever QUL_PAGE_GROUPS says. The pages link each other
  # as `tutorials.md`, which resolves to the raw URL of the linked page. An unknown key is a 404.
  class DocsMarkdownController < EdgeCachedController
    def show
      markdown = DocsMarkdown.find(params.expect(:key)) or return head :not_found

      response.headers['Vary'] = 'Accept'
      render plain: markdown, content_type: 'text/markdown' if stale_for_everyone?(markdown)
    end
  end
end
