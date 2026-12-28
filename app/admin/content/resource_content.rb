# frozen_string_literal: true

ActiveAdmin.register ResourceContent do
  before_action do
    ActiveStorage::Current.url_options = {
      protocol: request.protocol,
      host: request.host,
      port: request.port,
    }
  end

  searchable_select_options(
    scope: ResourceContent,
    text_attribute: :humanize,
    filter: lambda do |term, scope|
      scope.ransack(
        name_cont: term,
        language_name_cont: term,
        resource_id_eq: term,
        id_eq: term,
        m: 'or',
      ).result
    end,
  )

  menu parent: 'Content', priority: 1
  actions :all, except: :destroy

  scope :with_footnotes
  scope :from_quranenc
  scope :approved

  scope :without_downloadable_resources, group: 'downloadable'
  scope :with_downloadable_resources, group: 'downloadable'

  includes :language,
           :author,
           :data_source

  filter :name
  filter :approved
  filter :quran_enc_key, as: :string
  filter :slug, as: :string
  filter :data_source, as: :searchable_select,
                       ajax: { resource: DataSource }
  filter :licence, as: :select, collection: -> { ResourceLicence.filter_options }
  filter :permission_to_host, as: :select, collection: lambda {
    ResourcePermission.permission_to_hosts.keys
  }
  filter :permission_to_share, as: :select, collection: lambda {
    ResourcePermission.permission_to_shares.keys
  }
  filter :cardinality_type, as: :select, collection: lambda {
    ResourceContent.collection_for_cardinality_type
  }
  filter :resource_type, as: :select, collection: lambda {
    ResourceContent.collection_for_resource_type
  }
  filter :sub_type, as: :select, collection: lambda {
    ResourceContent.collection_for_sub_type
  }
  filter :language, as: :searchable_select,
                    ajax: { resource: Language }
  filter :created_at
  filter :updated_at

  ActiveAdminViewHelpers.render_translated_name_sidebar(self)

  action_item :approve, only: :show, if: -> { can? :manage, ResourceContent } do
    link_to approve_cms_resource_content_path(resource), method: :put, data: { confirm: 'Are you sure?' } do
      resource.approved? ? 'Un Approve!' : 'Approve!'
    end
  end

  action_item :delete_resource_content, only: :show, if: -> { current_user&.super_admin? && !resource.approved? } do
    link_to 'Delete Resource Content', '#_',
            class: 'text-danger',
            data: {
              controller: 'ajax-modal',
              url: confirm_delete_cms_resource_content_path(resource),
            }
  end

  action_item :import_draft, only: :show, if: -> { can? :manage, Draft::Translation } do
    if resource.syncable?
      type = resource.tafsir? ? 'tafsir' : 'translation'
      link_to "Import Draft #{type}", import_draft_cms_resource_content_path(resource), method: :put,
                                                                                        data: { confirm: "Are you sure to import #{type} for this resource from QuranEnc?" }
    end
  end

  member_action :confirm_delete, method: :get do
    unless current_user&.super_admin?
      return render plain: 'Only super admins can delete resource contents.', status: :forbidden
    end

    render partial: 'admin/confirm_delete_resource_content',
           locals: {
             resource: resource,
             destroy_url: destroy_resource_content_cms_resource_content_path(resource),
           }
  end

  member_action :destroy_resource_content, method: :delete do
    unless current_user&.super_admin?
      return redirect_to [:cms, resource], alert: 'Only super admins can delete resource contents.'
    end

    name = resource.confirmation_name

    # Case-sensitive, only surrounding whitespace is ignored.
    if params[:confirm_name].to_s.strip != name
      return redirect_to [:cms, resource], alert: "The name you typed doesn't match, nothing was deleted."
    end

    blockers = resource.deletion_blockers
    if blockers.present?
      return redirect_to [:cms, resource],
                         alert: "Resource content #{blockers.to_sentence}, nothing was deleted."
    end

    resource.destroy_with_data!

    redirect_to cms_resource_contents_path, notice: "#{name} and all of its data have been deleted."
  end

  member_action :upload_file, method: 'post' do
    authorize! :upload_file, resource

    permitted = params.require(:resource_content).permit source_files: []

    permitted['source_files'].each do |attachment|
      resource.source_files.attach(attachment)
    end

    redirect_to [:cms, resource], notice: 'File saved successfully'
  end

  member_action :approve, method: 'put' do
    authorize! :update, resource
    resource.toggle_approve!

    redirect_to [:cms, resource], notice: resource.approved? ? 'Approved successfully' : 'Un approved successfully'
  end

  member_action :validate_draft, method: 'get' do
    @resource = resource
    @issues = resource.check_for_missing_draft_tafsirs
    render partial: 'admin/validate_draft_tafsir'
  end

  member_action :compare_ayah_grouping, method: 'get' do
    @resource = resource
    @comparison = resource.compare_draft_tafsir_ayah_grouping
    render partial: 'admin/compare_draft_tafsir_ayah_grouping'
  end

  member_action :draft_tafsir_ayah_text, method: 'get' do
    @resource = resource
    @verse_key = params[:verse_key]
    verse = Verse.find_by(verse_key: @verse_key)

    # Look up the row whose group covers this ayah, not just the one keyed to
    # it, since a grouped tafsir only stores a row for the group's first ayah.
    covering = lambda do |scope|
      return nil if verse.nil?

      scope
        .where(resource_content_id: resource.id)
        .where('start_verse_id <= :id AND end_verse_id >= :id', id: verse.id)
        .order('start_verse_id ASC, end_verse_id DESC')
        .first
    end

    @current_tafsir = covering.call(Tafsir) || Tafsir.where(resource_content_id: resource.id,
                                                            verse_key: @verse_key,).first
    @draft_tafsir = covering.call(Draft::Tafsir) || Draft::Tafsir.where(resource_content_id: resource.id,
                                                                        verse_key: @verse_key,).first

    render partial: 'admin/draft_tafsir_ayah_text', layout: false
  end

  # The Approve popup of the draft translations and draft tafsirs pages (Draft::ApprovalChecklist)
  member_action :approve_draft_form, method: 'get' do
    authorize! :manage, resource

    @checklist = Draft::ApprovalChecklist.new(resource)
    render partial: 'admin/approve_draft'
  end

  member_action :import_draft, method: 'put' do
    authorize! :manage, resource

    if params[:approved] && params[:checklist].present? && Draft::ApprovalChecklist.supports?(resource)
      options = params.permit(:changelog_title, :changelog_text, :refresh_downloads, :notify_users,
                              :tarteel_export, :tarteel_format,).to_h
      DraftContent::ApprovalRunJob.perform_later(resource.id, current_user.id, options)
      flash[:notice] = "#{resource.name} will be imported shortly. You will get an email when every step has run."
    elsif params[:approved]
      if resource.tafsir?
        DraftContent::ApproveDraftTafsirJob.perform_later(resource.id)
      elsif resource.chapter_info?
        DraftContent::ApproveDraftSurahInfoJob.perform_later(resource.id)
      elsif resource.transliteration? && resource.one_ayah?
        DraftContent::ApproveDraftTransliterationJob.perform_later(resource.id)
      elsif resource.transliteration? && resource.one_word?
        DraftContent::ApproveDraftWordTransliterationJob.perform_later(resource.id)
      elsif resource.translation?
        if resource.one_word?
          DraftContent::ApproveDraftWordTranslationJob.perform_later(resource.id)
        else
          DraftContent::ApproveDraftTranslationJob.perform_later(resource.id)
        end
      end
      flash[:notice] = "#{resource.name} will be imported shortly!"
    elsif params[:remove_draft]
      if resource.tafsir?
        Draft::Tafsir.where(resource_content_id: resource.id).delete_all
      elsif resource.chapter_info?
        Draft::SurahInfo.where(resource_content_id: resource.id).delete_all
      elsif resource.transliteration? && resource.one_ayah?
        Draft::Transliteration.where(resource_content_id: resource.id).delete_all
      elsif resource.transliteration? && resource.one_word?
        Draft::WordTransliteration.where(resource_content_id: resource.id).delete_all
      elsif resource.translation?
        if resource.one_word?
          Draft::WordTranslation.where(resource_content_id: resource.id).delete_all
        else
          Draft::Translation.where(resource_content_id: resource.id).delete_all
        end
      end
      flash[:notice] = "#{resource.name} will be removed shortly!"
    elsif resource.syncable?
      DraftContent::ImportDraftContentJob.perform_later(resource.id)
      flash[:notice] = "#{resource.name} will be synced shortly!"
    end

    url = if resource.tafsir?
            "/cms/draft_tafsirs?q%5Bresource_content_id_eq%5D=#{resource.id}"
          elsif resource.chapter_info?
            "/cms/draft_surah_infos?q%5Bresource_content_id_eq%5D=#{resource.id}"
          elsif resource.transliteration? && resource.one_ayah?
            "/cms/draft_transliterations?q%5Bresource_content_id_eq%5D=#{resource.id}"
          elsif resource.transliteration? && resource.one_word?
            "/cms/draft_word_transliterations?q%5Bresource_content_id_eq%5D=#{resource.id}"
          elsif resource.translation?
            if resource.one_word?
              "/cms/draft_word_translations?q%5Bresource_content_id_eq%5D=#{resource.id}"
            else
              "/cms/draft_translations?q%5Bresource_content_id_eq%5D=#{resource.id}"
            end
          else
            [:cms, resource]
          end

    redirect_to url
  end

  member_action :import_draft_content, method: 'put' do
    authorize! :manage, resource

    if params[:approved]
      if resource.tafsir?
        DraftContent::ApproveDraftTafsirJob.perform_later(resource.id, nil, use_draft_content: true)
      elsif resource.translation?
        if resource.one_word?
          DraftContent::ApproveDraftWordTranslationJob.perform_later(resource.id, nil, use_draft_content: true)
        else
          DraftContent::ApproveDraftTranslationJob.perform_later(resource.id, nil, use_draft_content: true)
        end
      elsif resource.uloom_content?
        DraftContent::ApproveDraftUloomContentJob.perform_later(resource.id)
      elsif resource.root_detail?
        DraftContent::ApproveDraftRootDetailJob.perform_later(resource.id)
      end
      flash[:notice] = "#{resource.name} drafts will be imported shortly!"
    elsif params[:remove_draft]
      Draft::Content.where(resource_content_id: resource.id).delete_all
      flash[:notice] = "#{resource.name} drafts will be removed shortly!"
    elsif resource.syncable?
      DraftContent::ImportDraftContentJob.perform_later(resource.id)
      flash[:notice] = "#{resource.name} will be synced shortly!"
    end

    redirect_to "/cms/draft_contents?q%5Bresource_content_id_eq%5D=#{resource.id}"
  end

  member_action :export, method: 'put' do
    authorize! :export, resource

    permitted = params
      .require(:resource_content)
      .permit(
        :export_file_name,
        :include_footnote,
        :export_format,
      )
      .to_h
    export_type = permitted[:export_format].to_s.strip
    resource.touch # update version

    if export_type == 'sqlite'
      ExportTranslationJob.perform_later(resource.id, permitted[:export_file_name],
                                         permitted[:include_footnote] == 'true', current_user.id,)
    elsif export_type == 'raw_files'
      Export::RawTrafsirJob.perform_later(resource.id, permitted[:export_file_name], current_user.id)
    elsif ['json_nested_array', 'json_text_chunks'].include?(export_type)
      Export::TranslationJob.perform_later(resource.id, current_user.id, export_type == 'json_nested_array')
    elsif export_type == 'tafsir_json'
      if resource.tafsir?
        Export::TafsirJob.perform_later(resource.id, permitted[:export_file_name].to_s.strip, current_user.id)
      end
    else
      flash[:error] = 'Invalid export type'
      return redirect_to [:cms, resource]
    end

    redirect_to [:cms, resource],
                notice: "#{resource.name} will be exported and sent to you via email. You can also download the export from this page after few minutes."
  end

  member_action :export_draft_translations, method: 'get' do
    authorize! :export, resource

    data = Draft::TranslationTransfer.export(resource)

    send_data JSON.generate(data, state: JsonNoEscapeHtmlState.new),
              filename: "draft-translations-#{resource.id}.json",
              type: 'application/json'
  end

  index do
    id_column

    column :name
    column :slug
    column :approved
    column :cardinality_type
    column :sub_type
    column :records_count

    column :language do |resource|
      link_to resource.language_name, cms_language_path(resource.language_id) if resource.language_id
    end
    column :created_at
    column :updated_at

    actions
  end

  show do
    permission = resource.resource_permission

    if permission&.copyright_notice.present?
      div class: 'p-4 mb-4 bg-red-50 border border-red-200 text-red-800 rounded text-lg' do
        safe_html permission.copyright_notice
      end
    end

    attributes_table do
      row :id
      row :name
      row :approved
      row :language
      row :priority
      row :cardinality_type
      row :sub_type
      row :resource_type
      row :records_count
      row :slug
      row :author
      row :data_source
      row :mobile_translation_id

      if can?(:download,
              :restricted_content,) || permission.blank? || permission&.share_permission_is_granted? || permission&.share_permission_is_unknown?
        row :sqlite_db do
          link_to 'Download', resource.sqlite_database.url if resource.sqlite_database.attacked?
        end
      end

      row :sqlite_db_generated_at do
        time = resource.sqlite_db_generated_at
        time&.strftime('%B %d, %Y at %I:%M %P %Z')
      end

      row :created_at do
        time = resource.created_at
        time&.strftime('%B %d, %Y at %I:%M %P %Z')
      end
      row :updated_at do
        time = resource.updated_at
        time&.strftime('%B %d, %Y at %I:%M %P %Z')
      end

      if can? :read, Licence
        row :licence do
          link = resource.resource_licence
          if link
            link_to link.licence.name,
                    cms_licence_path(link.licence, example: resource.id, anchor: 'licence-preview')
          end
        end
      end

      if can? :read, ResourcePermission
        row :resource_permission do
          if permission
            link_to "Permission to host: #{permission.permission_to_host} <br> Permission to share: #{permission.permission_to_share}".html_safe,
                    [:cms, permission]
          else
            link_to 'Add', new_cms_resource_permission_path(resource_content_id: resource.id)
          end
        end
      end

      row :resource_info do
        div resource.resource_info.to_s.html_safe
      end

      row :meta_data do
        if resource.meta_data.present?
          pre do
            code do
              JSON.pretty_generate(resource.meta_data)
            end
          end
        end
      end

      row :draft_translations do
        if resource.has_draft_translation?
          if resource.tafsir?
            link_to("View draft tafsirs (#{resource.draft_translations.size} records)",
                    "/cms/draft_tafsirs?q%5Bresource_content_id_eq%5D=#{resource.id}",)
          elsif resource.chapter_info?
            link_to("View draft surah info (#{resource.draft_translations.size} records)",
                    "/cms/draft_surah_infos?q%5Bresource_content_id_eq%5D=#{resource.id}",)
          elsif resource.transliteration?
            path = resource.one_word? ? 'draft_word_transliterations' : 'draft_transliterations'
            link_to("View draft transliterations (#{resource.draft_translations.size} records)",
                    "/cms/#{path}?q%5Bresource_content_id_eq%5D=#{resource.id}",)
          elsif resource.one_word?
            link_to("View draft translations (#{resource.draft_translations.size} records)",
                    "/cms/draft_word_translations?q%5Bresource_content_id_eq%5D=#{resource.id}",)
          else
            link_to("View draft translations (#{resource.draft_translations.size} records)",
                    "/cms/draft_translations?q%5Bresource_content_id_eq%5D=#{resource.id}",)
          end
        else
          'No draft translation imported.'
        end
      end
    end

    panel "Downloadable resources (#{resource.downloadable_resources.size})" do
      table do
        thead do
          td 'ID'
          td 'Name'
          td 'Published'
        end

        tbody do
          resource.downloadable_resources.each do |r|
            tr do
              td link_to(r.id, [:cms, r])
              td r.name
              td r.published?
            end
          end
        end
      end
    end

    if can? :create, ChangeLog
      panel "Change Logs (#{resource.change_logs.size})" do
        div do
          if can?(:create, ChangeLog)
            text_node link_to('Add Change Log',
                              new_cms_change_log_path(change_log: { resource_content_id: resource.id }), class: 'button',)
          end
        end

        table_for resource.change_logs.includes(:user) do
          column :title do |change_log|
            link_to change_log.title, [:cms, change_log]
          end
          column :published
          column :delivered
          column('Created by', &:user)
          column :created_at
          column :excerpt
        end
      end
    end

    active_admin_comments
  end

  form do |f|
    f.inputs 'Resource content Details' do
      f.input :name
      f.input :slug
      f.input :approved
      f.input :language_id,
              as: :searchable_select,
              ajax: { resource: Language }

      f.input :author_id,
              as: :searchable_select,
              ajax: { resource: Author }

      f.input :data_source_id,
              as: :searchable_select,
              ajax: { resource: DataSource }

      f.input :language_name
      f.input :priority
      f.input :mobile_translation_id

      f.input :cardinality_type, as: :select, collection: ResourceContent.collection_for_cardinality_type

      f.input :resource_type
      f.input :resource_id

      f.input :sub_type, as: :select, collection: ResourceContent.collection_for_sub_type
      f.input :resource_info, input_html: { data: { controller: 'tinymce' } }
      f.input :meta_data, input_html: { data: { controller: 'json-editor', json: resource.meta_data } }
    end
    f.actions
  end

  permit_params do
    [
      :name,
      :language_name,
      :approved,
      :language_id,
      :cardinality_type,
      :resource_type,
      :resource_id,
      :sub_type,
      :author_id,
      :data_source_id,
      :slug,
      :priority,
      :mobile_translation_id,
      :resource_info,
      :meta_data,
      { tag_ids: [] },
    ]
  end

  sidebar 'Files for this resource', only: :show do
    if can?(:manage, ResourceContent)
      div do
        render 'admin/upload_file_form'
      end
    end

    table do
      thead do
        th 'Id'
        th 'Name'
        th 'Preview'
      end

      tbody do
        resource.source_files.each do |file|
          tr do
            td file.id
            td file.blob.filename
            td link_to 'View', file.url, target: '_blank', rel: 'noopener'
          end
        end
      end
    end
  end

  sidebar 'Data for this resource', only: :show do
    div do
      if resource.translation?
        if resource.one_word?
          link_to 'WBW Translations', "/cms/word_translations?q%5Bresource_content_id_eq%5D=#{resource.id}"
        else
          link_to 'Translations', "/cms/translations?q%5Bresource_content_id_eq%5D=#{resource.id}"
        end
      elsif resource.tafsir?
        link_to 'Tafsir', "/cms/tafsirs?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.transliteration?
        if resource.one_word?
          link_to 'WBW Transliterations',
                  "/cms/word_transliterations?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
        else
          link_to 'Transliteration',
                  "/cms/transliterations?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
        end
      elsif resource.root_detail?
        link_to 'Root details',
                "/cms/root_details?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.chapter_info?
        link_to 'Chapter info',
                "/cms/chapter_infos?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.tokens?
        link_to 'Quran Text', "/cms/tokens?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.video?
        link_to 'Media content',
                "/cms/media_contents?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.foot_note?
        link_to 'Footnotes', "/cms/foot_notes?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.topic?
        link_to 'Topics', "/cms/topics?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      elsif resource.recitation?
        if resource.chapter?
          link_to 'Surah recitations',
                  "/cms/audio_chapter_audio_files?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
        else
          link_to 'Ayah recitations',
                  "/cms/recitations?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
        end
      elsif resource.mushaf_layout?
        link_to 'Mushaf pages', "/cms/mushaf_pages?q%5Bmushaf_id_eq%5D=#{resource.get_mushaf_id}"
      elsif resource.uloom_content?
        link_to 'UloomContents',
                "/cms/uloom_contents?q%5Bresource_content_id_eq%5D=#{resource.id}&order=id_desc&commit=Filter"
      end
    end
  end

  sidebar 'Export data', only: :show, if: lambda {
    can?(:export, resource) && (resource.translation? || resource.tafsir?)
  } do
    div do
      render 'admin/export_options'
    end
  end

  sidebar 'Draft translations', only: :show, if: lambda {
    can?(:manage, resource) && resource.translation? && !resource.one_word?
  } do
    div do
      render 'admin/draft_translations_transfer'
    end
  end

  sidebar 'Contribution access', only: :show, if: -> { can?(:manage, resource) } do
    table do
      thead do
        th 'id'
        th 'name'
      end

      tbody do
        resource.user_projects.includes(:user).each do |project|
          tr do
            td link_to(project.id, [:cms, project])
            td link_to(project.user.name, [:cms, project.user])
          end
        end
      end
    end
  end

  sidebar 'Tags', only: :show do
    table do
      thead do
        th 'id'
        th 'name'
      end

      tbody do
        resource.tags.each do |tag|
          tr do
            td link_to(tag.id, [:cms, tag])
            td tag.name
          end
        end
      end
    end

    if can?(:manage, Tag)
      div do
        render 'admin/add_tags_form'
      end
    end
  end
end
