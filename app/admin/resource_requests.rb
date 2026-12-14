# frozen_string_literal: true

# Resource requests sent from the new pages. A new request waits for review: editors improve its
# title and description if needed and approve it (the "Awaiting review" scope, Approve on a row, the
# request's page or a batch), which puts it on the public list, or hide it. Apart from that they set
# the status visitors see. Requests are not created or removed here. Admins only (Ability),
# because a request names the user who sent it and carries their source files, which download
# here through signed links.
ActiveAdmin.register ResourceRequest do
  menu parent: 'Settings', label: 'Resource requests'
  actions :index, :show, :edit, :update
  config.batch_actions = true
  batch_action :destroy, false

  scope :all, default: true
  scope('Awaiting review', &:awaiting_review)
  scope('Visible', &:visible)
  scope('Hidden') { |requests| requests.where(hidden: true) }

  filter :title
  filter :resource_type
  filter :status, as: :select, collection: -> { ResourceRequest::STATUSES.invert }
  filter :reviewed
  filter :hidden
  filter :created_at

  includes :user, :votes, source_files_attachments: :blob

  batch_action :approve do |ids|
    authorize! :update, ResourceRequest
    count = ResourceRequest.where(id: ids).update_all(reviewed: true, updated_at: Time.current)
    redirect_to collection_path, notice: "#{count} #{'request'.pluralize(count)} approved."
  end

  batch_action :hide do |ids|
    authorize! :update, ResourceRequest
    count = ResourceRequest.where(id: ids).update_all(hidden: true, updated_at: Time.current)
    redirect_to collection_path, notice: "#{count} #{'request'.pluralize(count)} hidden."
  end

  member_action :approve, method: :put do
    resource.update_columns(reviewed: true, updated_at: Time.current)
    redirect_back_or_to resource_path, notice: 'Request approved.'
  end

  action_item :approve, only: :show, if: -> { !resource.reviewed? && can?(:update, resource) } do
    link_to 'Approve', approve_cms_resource_request_path(resource), method: :put
  end

  index do
    selectable_column
    id_column
    column :title
    column :resource_type
    column :language
    column(:status, &:status_label)
    column :reviewed
    column :hidden
    column(:votes) { |request| request.votes.size }
    column(:files) { |request| request.source_files.size }
    column :user
    column :created_at
    actions do |request|
      unless request.reviewed?
        link_to 'Approve', approve_cms_resource_request_path(request), method: :put, class: 'member_link'
      end
    end
  end

  show do
    attributes_table do
      row :id
      row :title
      row :description
      row :resource_type
      row :language
      row :author
      row :book_name
      row :publisher
      row :publishing_year
      row :license_details
      row(:source_url) do |request|
        link_to(request.source_url, request.source_url, rel: 'noopener noreferrer nofollow') if request.source_url
      end
      row(:source_files) do |request|
        safe_join(request.source_files.map do |file|
          link_to("#{file.filename} (#{number_to_human_size(file.byte_size)})",
                  rails_blob_path(file, disposition: 'attachment'),)
        end, tag.br,)
      end
      row(:status, &:status_label)
      row :reviewed
      row :hidden
      row(:votes) { |request| request.votes.size }
      row(:sent_by) { |request| request.user&.email }
      row :created_at
      row :updated_at
    end
    active_admin_comments
  end

  form do |f|
    f.semantic_errors(*f.object.errors.attribute_names)
    f.inputs do
      f.input :title
      f.input :description
      f.input :reviewed, hint: 'Only reviewed requests are on the public list. Improve the title and description first.'
      f.input :status, as: :select, collection: ResourceRequest::STATUSES.invert, include_blank: false
      f.input :hidden, hint: 'Hidden requests are left out of the public list and cannot be voted on.'
    end
    f.actions
  end

  permit_params :title, :description, :reviewed, :status, :hidden
end
