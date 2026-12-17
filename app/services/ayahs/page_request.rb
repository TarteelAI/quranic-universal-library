# frozen_string_literal: true

module Ayahs
  # Route constraint for the ayah page at /ayah/:key (Site::AyahsController). The old tool pages
  # open /ayah/:key in a dialog (ajax-modal), with `fetch` (Accept */* or the Turbo Stream type),
  # and the dialog's own links load into a Turbo Frame. Those requests keep the old answer
  # (AyahController); the page answers page loads (Accept names text/html) and Inertia visits.
  module PageRequest
    def self.matches?(request)
      return true if request.headers['X-Inertia'].present?

      accept = request.headers['Accept'].to_s
      !request.xhr? && request.headers['Turbo-Frame'].blank? && accept.include?('text/html') &&
        accept.exclude?('turbo-stream')
    end
  end
end
