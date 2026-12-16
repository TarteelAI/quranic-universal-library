# frozen_string_literal: true

module Catalog
  # The licence of a resource as its Licence tab shows it (Catalog::ResourcePage::LicenceTerms).
  # The usage lists, terms, note, credits, special thanks and copyright holders are sanitized
  # HTML (ResourcePage::HTML_TAGS).
  class LicenceTermsResource < ApplicationResource
    typelize name: :string, title: :string, short_name: [:string, { nullable: true }],
             summary: [:string, { nullable: true }], url: [:string, { nullable: true }],
             allowed: [:string, { nullable: true }], ask_first: [:string, { nullable: true }],
             prohibited: [:string, { nullable: true }], terms: [:string, { nullable: true }],
             notes: [:string, { nullable: true }], copyright_holders: [:string, { nullable: true }],
             credits: [:string, { multi: true }], special_thanks: [:string, { multi: true }]
    attributes :name, :title, :short_name, :summary, :url, :allowed, :ask_first, :prohibited, :terms, :notes,
               :copyright_holders, :credits, :special_thanks

    typelize contact: { nullable: true }
    one :contact, resource: ReferenceResource
  end
end
