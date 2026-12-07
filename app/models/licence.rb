# frozen_string_literal: true

# == Schema Information
#
# Table name: licences
#
#  id                            :bigint           not null, primary key
#  allowed_usage                 :text
#  allowed_usage_with_permission :text
#  attribution                   :text
#  contact                       :string
#  copyright_holders             :text
#  credits                       :text
#  name                          :string           not null
#  prohibited_usage              :text
#  publish_on_qul                :boolean          default(FALSE), not null
#  short_name                    :string
#  special_thanks                :text
#  summary                       :text
#  title                         :string           not null
#  terms_and_conditions          :text
#  url                           :string
#  created_at                    :datetime         not null
#  updated_at                    :datetime         not null
#
class Licence < ApplicationRecord
  HTML_FIELDS = [:allowed_usage, :allowed_usage_with_permission, :prohibited_usage, :terms_and_conditions,
                 :copyright_holders, :credits, :special_thanks,].freeze

  has_many :resource_licences, dependent: :destroy

  # TODO: Old per-content rows, still read by pages not yet moved to resource_licences. Dropped later.
  has_many :resource_permissions, dependent: :nullify

  validates :name, :title, presence: true

  scope :publishable, -> { where(publish_on_qul: true) }

  # resource_contents live in the Quran database, so this can't be a has_many :through.
  def resource_contents
    ResourceContent.where(id: resource_licences.pluck(:resource_content_id))
  end

  def add_resource_contents(ids)
    transaction do
      ids.each { |id| ResourceLicence.find_or_initialize_by(resource_content_id: id).update!(licence: self) }
    end
  end

  # The short label users see on badges, e.g. CC BY 4.0.
  def badge_name
    short_name.presence || title
  end
end
