# frozen_string_literal: true

class SiteNavResource < ApplicationResource
  one :home, resource: SiteNavLinkResource
  many :menus, resource: SiteNavMenuResource
  one :search, resource: SiteNavLinkResource
  many :footer, resource: SiteNavGroupResource
  one :request, resource: SiteNavLinkResource
  # The signed-in user's profile and account settings, in the header's account menu.
  one :profile, resource: SiteNavLinkResource
  one :settings, resource: SiteNavLinkResource
  # The kinds of resource the request form offers, with the fields each asks for; empty while the
  # `requests` group is off.
  many :request_types, resource: Requests::TypeResource
end
