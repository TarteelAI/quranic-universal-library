# frozen_string_literal: true

# == Schema Information
#
# Table name: resource_licences
#
#  id                  :bigint           not null, primary key
#  attribution         :text
#  confidence          :string           default("unverified"), not null
#  credits             :text
#  notes               :text
#  published           :boolean          default(FALSE), not null
#  source_url          :string
#  special_thanks      :text
#  created_at          :datetime         not null
#  updated_at          :datetime         not null
#  licence_id          :bigint           not null
#  resource_content_id :integer          not null
#
class ResourceLicence < ApplicationRecord
  DETAILS = [:attribution, :credits, :special_thanks, :source_url, :notes].freeze

  HTML_FIELDS = [:credits, :special_thanks, :notes].freeze

  CONFIDENCE = ['confirmed', 'published', 'unverified'].freeze

  belongs_to :licence
  belongs_to :resource_content

  validates :resource_content_id, uniqueness: true
  validates :confidence, inclusion: { in: CONFIDENCE }

  scope :published, -> { where(published: true) }

  NONE = 'none'

  def self.filter_options
    [['No licence', NONE], *Licence.order(:name).pluck(:name, :id)]
  end

  def self.filter_ids(value)
    return [pluck(:resource_content_id), true] if value.to_s == NONE

    [where(licence_id: value).pluck(:resource_content_id), false]
  end

  def custom?
    DETAILS.any? { |field| self[field].present? }
  end

  def attribution_text
    attribution.presence || licence.attribution.presence
  end
end
