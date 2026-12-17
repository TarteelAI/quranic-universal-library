# frozen_string_literal: true

module Content
  # /docs/:key.md, and /docs/:key asking for text/markdown (Content::DocsMarkdown): a docs
  # page's Markdown as written, for agents, whatever QUL_PAGE_GROUPS says. The pages link each other
  # as `tutorials.md`, which resolves to the raw URL of the linked page. An unknown key is a 404.
  class DocsMarkdownController < EdgeCachedController
    after_action :clear_vary_for_md

    def show
      markdown = DocsMarkdown.find(params.expect(:key)) or return head :not_found

      render plain: markdown, content_type: 'text/markdown' if stale_markdown?(markdown)
    end

    private

    def stale_markdown?(markdown)
      return stale_for_everyone?(markdown) if request.path.end_with?('.md')

      response.headers['Vary'] = 'Accept'
      expires_in MAX_AGE
      stale?(etag: markdown)
    end

    def clear_vary_for_md
      response.headers.delete('Vary') if request.path.end_with?('.md')
    end
  end
end
