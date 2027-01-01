# frozen_string_literal: true

module Catalog
  # The values editors set by hand for the computed catalog fields (Catalog::Derived), each under a key
  # of the resource's `meta_data`. An invalid value is ignored. `reciter`, `style` and `riwayah` name a
  # row of those tables, for a recitation whose own link is missing; a name several rows have
  # (NamedRows) is ignored too, with a warning in the log.
  class Overrides
    # Field => the `meta_data` key that overrides it.
    KEYS = {
      display_name: 'display-name',
      script_family: 'script-family',
      rendering: 'rendering',
      status: 'status',
      superseded_by: 'superseded-by',
      group: 'group',
      version: 'version-label',
      reciter: 'reciter',
      style: 'style',
      riwayah: 'riwayah',
    }.freeze

    # An editor's name for something (the `display-name` key): a non-blank String, squished.
    def self.name(value)
      value.squish.presence if value.is_a?(String)
    end

    # `resources` are the whole catalog, which a replacement is looked up in.
    def initialize(resources)
      @resources = resources
    end

    # The valid overrides of a resource: field => value.
    def of(resource)
      return {} if resource.meta_data.blank?

      KEYS.to_h { |field, key| [field, override(field, resource.meta_value(key), resource)] }.compact
    end

    private

    def override(field, value, resource)
      case field
      when :display_name, :group, :version then self.class.name(value)
      when :script_family then choice(value, Derived::SCRIPT_FAMILIES)
      when :rendering then choice(value, Derived::RENDERINGS)
      when :status then choice(value, Derived::STATUSES)
      when :superseded_by then other_resource(value, resource)
      when :reciter, :style, :riwayah then named_row(field, value, resource)
      end
    end

    def choice(value, allowed)
      key = value.to_s.strip.downcase.tr('- ', '__')
      key if allowed.include?(key)
    end

    # The reciter ([id, name]), style or riwayah (its name) a name stands for, when there is one.
    def named_row(field, value, resource)
      return if value.blank?

      rows = (@named_rows ||= NamedRows.new).find(field, value)
      if rows.many?
        Rails.logger.warn("Resource #{resource.id}: #{field} override ignored, #{rows.size} rows have its name")
        return
      end
      field == :reciter ? rows.first : rows.first&.last
    end

    # Another resource, named by slug or id.
    def other_resource(value, resource)
      name = value.to_s.strip
      return if name.empty?

      @by_slug ||= @resources.select { |other| other.slug.present? }.index_by(&:slug)
      found = @by_slug[name] || (name.match?(/\A\d+\z/) && @resources.find { |other| other.id == name.to_i })
      found if found && found.id != resource.id
    end
  end
end
