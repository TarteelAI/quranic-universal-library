# frozen_string_literal: true

ActiveAdmin.register Licence do
  menu parent: 'Settings'
  actions :all, except: :destroy

  filter :name
  filter :title
  filter :short_name
  filter :publish_on_qul
  filter :created_at

  index do
    id_column
    column :name
    column :title
    column :short_name
    column :publish_on_qul
    column :resources do |licence|
      licence.resource_licences.size
    end
    actions
  end

  show do
    example = licence.resource_licences.includes(:licence).find_by(resource_content_id: params[:example]) ||
              licence.resource_licences.includes(:licence).order(:id).first

    fields = [:name, :title, :short_name, :url, :publish_on_qul, :summary, :allowed_usage,
              :allowed_usage_with_permission, :prohibited_usage, :terms_and_conditions, :attribution,
              :copyright_holders, :contact, :credits, :special_thanks,]

    panel 'Fields' do
      table_for fields, class: 'licence-fields' do
        column('Field') { |field| strong Licence.human_attribute_name(field) }
        column 'Value' do |field|
          value = licence.public_send(field)
          if value.blank? && value != false
            span 'Empty, not shown', class: 'text-gray-400'
          elsif Licence::HTML_FIELDS.include?(field)
            div safe_html(value), class: 'prose prose-sm max-w-none'
          elsif field == :url
            web_link value
          else
            value.to_s
          end
        end
      end
      para "Created #{l licence.created_at, format: :long}, updated #{l licence.updated_at, format: :long}.",
           class: 'text-gray-500 text-sm mt-2'
    end

    panel "Resources using this licence (#{licence.resource_licences.size})" do
      div class: 'mb-3' do
        link_to 'Add resources', '#_',
                class: 'button',
                data: { controller: 'ajax-modal', css_class: 'modal-lg', url: add_resources_cms_licence_path(licence) }
        text_node ' '
        link_to 'Publish or unpublish', cms_resource_licences_path(q: { licence_id_eq: licence.id }), class: 'button'
      end

      para 'Each resource can add its own credit line, credits, special thanks, source and notes. ' \
           'Edit details to change them.', class: 'text-gray-600 text-sm'

      links = licence.resource_licences.index_by(&:resource_content_id)

      table_for licence.resource_contents.order(:sub_type, :name) do
        column :id
        column :name do |content|
          link_to content.name, [:cms, content]
        end
        column :type, &:sub_type
        column :language, &:language_name
        column('Shown on QUL') { |content| links[content.id].published? ? 'Yes' : 'No' }
        column 'Own details' do |content|
          ResourceLicence::DETAILS.select { |field| links[content.id][field].present? }
            .map { |field| ResourceLicence.human_attribute_name(field) }.join(', ')
        end
        column '' do |content|
          safe_join([
            link_to('Preview', cms_licence_path(licence, example: content.id, anchor: 'licence-preview')),
            link_to('Edit details', edit_cms_resource_licence_path(links[content.id])),
            link_to('Remove', remove_resource_cms_licence_path(licence, resource_content_id: content.id),
                    method: :delete, class: 'text-danger',
                    data: { confirm: "Remove #{content.name} from this licence? Its own details are deleted too." },),
          ], ' · ',)
        end
      end
    end

    panel 'Preview of the Licence tab', id: 'licence-preview' do
      render 'admin/licences/preview', licence:, example:
    end

    active_admin_comments
  end

  action_item :delete_licence, only: :show, if: -> { can? :destroy, resource } do
    link_to 'Delete Licence', '#_',
            class: 'text-danger',
            data: { controller: 'ajax-modal', url: confirm_delete_cms_licence_path(resource) }
  end

  member_action :confirm_delete, method: :get do
    authorize! :destroy, resource

    render partial: 'admin/confirm_delete_licence', locals: { licence: resource }
  end

  member_action :destroy_licence, method: :delete do
    authorize! :destroy, resource

    # Case-sensitive, only surrounding whitespace is ignored.
    if params[:confirm_name].to_s.strip != resource.name
      return redirect_to [:cms, resource], alert: "The name you typed doesn't match, nothing was deleted.",
                                           status: :see_other
    end

    name = resource.name
    resource.destroy!

    redirect_to cms_licences_path, notice: "#{name} has been deleted.", status: :see_other
  end

  member_action :add_resources, method: [:get, :post] do
    authorize! :update, resource

    if request.post?
      ids = Array(params[:resource_content_ids]).compact_blank.map(&:to_i)
      resource.add_resource_contents(ids)

      redirect_to [:cms, resource], notice: "Added #{ids.size} #{'resource'.pluralize(ids.size)} to this licence.",
                                    status: :see_other
    else
      query = params[:q].to_s.strip
      type = params[:type].presence
      linked = resource.resource_licences.pluck(:resource_content_id)

      contents = ResourceContent.where.not(id: linked).order(:sub_type, :name).limit(50)
      contents = contents.where(sub_type: type) if type
      if query.present?
        contents = if query.match?(/\A\d+\z/)
                     contents.where(id: query)
                   else
                     contents.where(
                       'name ILIKE :q OR language_name ILIKE :q', q: "%#{query}%",
                     )
                   end
      end
      other_licences = ResourceLicence.where(resource_content_id: contents.map(&:id))
        .includes(:licence).index_by(&:resource_content_id)

      locals = { licence: resource, contents:, other_licences:, query:, type: }

      if turbo_frame_request?
        render partial: 'admin/licence_resource_results', locals: locals
      else
        render partial: 'admin/licence_add_resources', locals: locals
      end
    end
  end

  member_action :remove_resource, method: :delete do
    authorize! :update, resource
    resource.resource_licences.where(resource_content_id: params[:resource_content_id].to_i).destroy_all
    redirect_to [:cms, resource], notice: 'Resource removed from this licence.', status: :see_other
  end

  permit_params :name, :title, :short_name, :url, :publish_on_qul, :summary, :allowed_usage,
                :allowed_usage_with_permission, :prohibited_usage, :terms_and_conditions, :attribution,
                :copyright_holders, :contact, :credits, :special_thanks

  form do |f|
    rich = { data: { controller: 'tinymce' } }

    f.inputs 'Licence' do
      f.input :name, hint: 'Internal label for the licence, used within the CMS for identification.'
      f.input :title, hint: 'Full name of the licence as seen by users.'
      f.input :short_name, hint: 'Abbreviated name of the licence, used in badges and lists.'
      f.input :url, hint: 'Link to the official licence text.'
      f.input :publish_on_qul, hint: 'Whether resources under this licence may be published on QUL.'
      f.input :summary, as: :text, input_html: { rows: 3 },
                        hint: 'Brief summary of the licence.'
    end

    f.inputs 'What users can do' do
      f.input :allowed_usage, input_html: rich,
                              hint: 'What is allowed for users to do without asking for special permission.'
      f.input :allowed_usage_with_permission, input_html: rich,
                                              hint: 'What is allowed for users to do only with special permission(i.e commercial use)'
      f.input :prohibited_usage, input_html: rich,
                                 hint: 'What is not allowed for users to do.'
      f.input :terms_and_conditions, input_html: rich,
                                     hint: 'Full terms and conditions of the licence.'
    end

    f.inputs 'Attribution and credits' do
      f.input :attribution, input_html: { rows: 3 },
                            hint: 'How users should attribute the work.'
      f.input :copyright_holders, input_html: rich,
                                  hint: 'Who holds the copyright for the work.'
      f.input :contact, hint: 'Contact information for permission requests.'
      f.input :credits, input_html: rich,
                        hint: 'Credits for the work, e.g. authors, developers, sources of the text.'
      f.input :special_thanks, input_html: rich,
                               hint: 'People to thank who are not credited above, e.g. those who reviewed or proofread the work.'
    end

    f.actions
  end
end
