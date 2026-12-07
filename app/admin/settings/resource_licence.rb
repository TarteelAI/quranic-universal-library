# frozen_string_literal: true

ActiveAdmin.register ResourceLicence do
  menu false
  actions :all, except: [:new, :create, :destroy]

  filter :licence
  filter :resource_content_id

  index do
    id_column
    column :resource_content
    column :licence
    column(:own_details) { |row| row.custom? ? 'Yes' : '' }
    actions
  end

  controller do
    def show
      redirect_to cms_licence_path(resource.licence, example: resource.resource_content_id, anchor: 'licence-preview')
    end

    def update
      update! { cms_licence_path(resource.licence, example: resource.resource_content_id, anchor: 'licence-preview') }
    end
  end

  permit_params :licence_id, :attribution, :credits, :special_thanks, :source_url, :notes

  form do |f|
    rich = { data: { controller: 'tinymce' } }

    f.inputs "Licence of #{f.object.resource_content&.name}" do
      f.input :licence, as: :searchable_select, collection: Licence.order(:name), include_blank: false,
                        hint: 'The shared licence this resource is under. Everything below is added to it for this resource only.'
    end

    f.inputs 'This resource only (leave empty to use only the licence)' do
      f.input :attribution, input_html: { rows: 3 },
                            hint: 'How this resource should be attributed.'
      f.input :source_url, hint: 'URL where this resource was obtained from.'
      f.input :credits, input_html: rich,
                        hint: 'Credits for this resource only, e.g. its translator or reviewers.'
      f.input :special_thanks, input_html: rich,
                               hint: 'e.g. those who reviewed or proofread this resource.'
      f.input :notes, input_html: rich,
                      hint: 'Additional notes about this resource\'s licence.'
    end

    f.actions
  end
end
