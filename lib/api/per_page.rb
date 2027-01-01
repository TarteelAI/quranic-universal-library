# frozen_string_literal: true

module Api
  # The page size an API request asks for with `per_page`: missing, zero or not a number means
  # the default, a negative number counts as positive, and anything above `max` is cut to `max`.
  module PerPage
    DEFAULT = 10

    def self.from(value, max:, default: DEFAULT)
      items = value.to_i.abs
      items = default if items.zero?

      [items, max].min
    end
  end
end
