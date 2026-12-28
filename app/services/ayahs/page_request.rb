# frozen_string_literal: true

module Ayahs
  # Route constraint for /ayah/:key: page loads and Inertia visits get the new page. The tool
  # pages' ayah dialog (fetch, XHR, Turbo Frame and Turbo Stream requests) keeps AyahController.
  module PageRequest
    def self.matches?(request)
      return true if request.headers['X-Inertia'].present?

      accept = request.headers['Accept'].to_s
      !request.xhr? && request.headers['Turbo-Frame'].blank? && accept.include?('text/html') &&
        accept.exclude?('turbo-stream')
    end
  end
end
