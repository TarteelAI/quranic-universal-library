# frozen_string_literal: true

# Base for the public, read-only answers agents and tools fetch (the raw Markdown of the docs, and
# later the catalog JSON): the same for every visitor, kept by shared caches and readable from any
# origin. Like Catalog::PreviewsController, it reads nothing of the visitor and writes no cookie:
# no session, no XSRF cookie, no Warden, no PaperTrail user.
class EdgeCachedController < ApplicationController
  MAX_AGE = 1.hour
  SHARED_MAX_AGE = 1.day

  self.allow_forgery_protection = false
  skip_before_action :set_paper_trail_whodunnit
  before_action do
    request.session_options[:skip] = true
    response.headers['Access-Control-Allow-Origin'] = '*'
  end

  private

  # Marks the answer shareable and answers 304 when the request's ETag matches; render only when true.
  def stale_for_everyone?(etag, max_age: MAX_AGE, shared_max_age: SHARED_MAX_AGE)
    expires_in max_age, public: true, 's-maxage': shared_max_age.to_i, stale_while_revalidate: shared_max_age
    stale?(etag: etag, public: true)
  end
end
