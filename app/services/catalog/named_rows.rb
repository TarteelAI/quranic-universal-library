# frozen_string_literal: true

module Catalog
  # Finds the reciter, style or riwayah an editor means by a name (Catalog::Overrides).
  class NamedRows
    def initialize(names = Recitations.names)
      @rows = names.transform_values do |rows|
        rows.map { |id, name| [id, name.to_s.strip] }.group_by { |_, name| TextKey.call(name) }.except('')
      end
    end

    # The [id, name] of each row `value` can mean: the rows of exactly this name, else those that differ
    # only in case, accents or punctuation. Several rows make the name ambiguous, and the caller
    # must not choose one of them.
    def find(field, value)
      rows = @rows.fetch(field).fetch(TextKey.call(value.to_s), [])
      rows.select { |_, name| name == value.to_s.squish }.presence || rows
    end
  end
end
