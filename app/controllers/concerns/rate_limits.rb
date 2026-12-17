# frozen_string_literal: true

# Where `rate_limit` counts requests: Rails.cache when backed by a real store, or a memory store
# when Rails.cache is NullStore (development/test) so limits still apply.
module RateLimits
  STORE = Rails.cache.is_a?(ActiveSupport::Cache::NullStore) ? ActiveSupport::Cache::MemoryStore.new : Rails.cache
end
