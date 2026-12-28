# frozen_string_literal: true

# QUL_PAGE_GROUPS: a comma-separated list of the optional page groups to serve ("apps,start,requests").
# A group not listed is a 404; unknown names (such as the retired `home` or `catalog`) are ignored.
# Routes wrap a group's URLs in `constraints(PageGroups.constraint(:apps))`.
module PageGroups
  GROUPS = ['apps', 'start', 'requests'].freeze

  def self.enabled
    ENV.fetch('QUL_PAGE_GROUPS', '').split(',').map(&:strip) & GROUPS
  end

  def self.enabled?(group)
    raise ArgumentError, "Unknown page group: #{group}" unless GROUPS.include?(group.to_s)

    enabled.include?(group.to_s)
  end

  def self.constraint(group)
    raise ArgumentError, "Unknown page group: #{group}" unless GROUPS.include?(group.to_s)

    ->(_request) { enabled?(group) }
  end
end
