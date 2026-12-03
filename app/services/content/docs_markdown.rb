# frozen_string_literal: true

module Content
  # The raw Markdown of the docs pages, for agents (Content::DocsMarkdownController), and the route
  # constraint for it at /docs/:key: a request that asks for text/markdown and not for a page (no
  # text/html, no XHR), for a key with a Markdown file. Every other request for /docs/:key (page
  # loads, Inertia visits, the old help dialogs' fetches, tag and partial-only keys) keeps its answer.
  module DocsMarkdown
    # A page's Markdown as written, or nil for an unknown key or one that is not a plain slug.
    def self.find(key)
      path = DocsPageService::DOCS_DIR.join("#{key}.md") if key.to_s.match?(DocsPageService::SLUG_PATTERN)
      path.read if path&.file?
    end

    def self.matches?(request)
      accept = request.headers['Accept'].to_s.downcase
      accept.include?('text/markdown') && accept.exclude?('text/html') && !request.xhr? &&
        find(request.path_parameters[:key]).present?
    end
  end
end
