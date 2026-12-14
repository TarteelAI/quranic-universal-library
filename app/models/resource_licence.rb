# frozen_string_literal: true

# == Schema Information
#
# Table name: resource_licences
#
#  id                  :bigint           not null, primary key
#  attribution         :text
#  credits             :text
#  notes               :text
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

  belongs_to :licence
  belongs_to :resource_content

  validates :resource_content_id, uniqueness: true

  def custom?
    DETAILS.any? { |field| self[field].present? }
  end

  def attribution_text
    attribution.presence || licence.attribution.presence
  end
end
