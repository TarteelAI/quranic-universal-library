# frozen_string_literal: true

# Where `rate_limit` counts requests: Rails.cache (Memcached) in production, a memory store elsewhere,
# because Rails.cache is a null store in development and test and would never limit anything.
module RateLimits
  STORE = Rails.env.production? ? Rails.cache : ActiveSupport::Cache::MemoryStore.new
end
