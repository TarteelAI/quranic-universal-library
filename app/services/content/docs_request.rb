# frozen_string_literal: true

module Content
  # Route constraint for /docs/:key. The old pages' help dialogs fetch it (Accept */*, or as XHR)
  # and read #title and #body out of the old answer, and some keys exist only as ERB partials under
  # app/views/docs. Those keep CommunityController#docs; page loads and Inertia visits get the new page.
  module DocsRequest
    PARTIALS = Rails.root.join('app', 'views', 'docs')
    KEY = /\A[a-z0-9_-]+\z/

    def self.matches?(request)
      page_request?(request) && !partial_only?(request.path_parameters[:key].to_s)
    end

    def self.page_request?(request)
      return true if request.headers['X-Inertia'].present?

      !request.xhr? && request.headers['Accept'].to_s.include?('text/html')
    end

    def self.partial_only?(key)
      key.match?(KEY) && PARTIALS.join("_#{key}.html.erb").file? && !DocsPageService::DOCS_DIR.join("#{key}.md").file?
    end
  end
end
