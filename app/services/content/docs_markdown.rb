# frozen_string_literal: true

module Content
  # The raw Markdown of the docs pages, for agents (Content::DocsMarkdownController), and the route
  # constraint for it at /docs/:key: a request that asks for text/markdown and not for a page (no
  # text/html, no XHR), for a key with a Markdown file. Every other request for /docs/:key (page
  # loads, Inertia visits, the old help dialogs' fetches, tag and partial-only keys) keeps its answer.
  module DocsMarkdown
    # A page's Markdown as written, or nil for an unknown key or one that is not a plain slug.
    def self.find(key)
      path_for(key)&.read
    end

    def self.matches?(request)
      types = accepted_types(request.headers['Accept'])
      types.include?('text/markdown') && types.exclude?('text/html') && !request.xhr? &&
        path_for(request.path_parameters[:key]).present?
    end

    def self.path_for(key)
      slug = key.to_s
      return if slug == 'readme' || !slug.match?(DocsPageService::SLUG_PATTERN)

      path = DocsPageService::DOCS_DIR.join("#{slug}.md")
      path if path.file?
    end

    # The media ranges of an Accept header with a positive quality (q=0 means "not this").
    def self.accepted_types(accept)
      accept.to_s.downcase.split(',').filter_map do |range|
        type, *params = range.split(';').map(&:strip)
        quality = params.find { |param| param.start_with?('q=') }&.delete_prefix('q=')
        type if quality.nil? || quality.to_f.positive?
      end
    end

    private_class_method :path_for, :accepted_types
  end
end
