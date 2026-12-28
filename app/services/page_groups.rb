# frozen_string_literal: true

# The page group setting: which groups of URLs the new Inertia pages serve beyond the permanent
# ones. It is one deploy-time variable, QUL_PAGE_GROUPS, a comma-separated list such as
# "apps,start,requests". The home page, the catalog, the content pages and the account pages (once
# the `home`, `catalog`, `content` and `account` groups) are always new pages and their old views
# are gone, so listing them changes nothing. `apps`, `start` and `requests` have no old views, so
# their URLs are 404s when not listed.
#
# Routes serve a group's URLs inside `constraints(PageGroups.constraint(:apps))`. The setting is
# read on every request, so turning a group off brings back the 404 with no code change (a restart
# picks up the new value).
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
