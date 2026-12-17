class ApplicationController < ActionController::Base
  before_action :init_presenter

  include Pagy::Backend
  include NormalizesPageParam
  helper_method :pagy
  include SeoHelper

  rescue_from ActionController::UnknownFormat,
              ActionController::RoutingError,
              ::AbstractController::ActionNotFound,
              ActiveRecord::RecordNotFound,
              Pagy::VariableError,
              with: ->(exception) { render_error 404, exception }

  # Bots ask for .json/.xml variants of html only pages. A template missing for
  # a format we never offered is a 404, not a crash.
  rescue_from ActionView::MissingTemplate do |exception|
    raise exception if request.format.html?

    render_error 404, exception
  end

  before_action :set_locale
  protect_from_forgery with: :exception
  # Papertrail audit user should be set after protect_from_forgery
  before_action :set_paper_trail_whodunnit

  def not_found
    render 'shared/not_found'
  end

  protected

  def set_locale
    @locale = params[:locale] || I18n.locale
  end

  def init_presenter
    @presenter = ApplicationPresenter.new(self)
  end

  # The contributor tools load some forms into a modal (ajax-modal), which reads the #title and
  # #body of the answer. An anonymous visitor gets a sign-in prompt shaped for it, since the
  # sign-in page itself is an Inertia page the modal cannot show.
  def authenticate_user_logged_in
    return if user_signed_in?
    return authenticate_user! unless params.key?(:modal)

    render 'shared/sign_in_modal', layout: false, locals: { return_to: sign_in_modal_return_path }
  end

  def sign_in_modal_return_path
    referer = URI.parse(request.referer.to_s)
    referer.host == request.host ? referer.request_uri : nil
  rescue URI::InvalidURIError
    nil
  end

  def user_for_paper_trail
    current_user&.to_gid
  end

  def sort_order
    s = (params[:sort_order].presence || 'asc').downcase

    if ['asc', 'desc'].include?(s)
      s
    else
      'asc'
    end
  end


  def can_manage?(resource)
    return false unless current_user

    if resource
      @access = if current_user.is_super_admin?
                  AdminProjectAccess.new
                elsif current_user.is_audio_annotator? && resource.recitation?
                  AdminProjectAccess.new
                else
                  access = current_user.user_projects.find_by(resource_content_id: resource.id)
                  access if access&.approved?
                end
    end
  end

  def access_denied_for_admin_resource(exception)
    redirect_to admin_root_path, alert: exception.message
  end

  def render_error(_status, exception)
    raise exception if Rails.env.development?

    render 'shared/not_found', formats: [:html], status: 404
  end

  def render_turbo_validations(resource, options = {})
    if options[:now_flash]
      flash.now[:alert] = 'Please fix the validation errors and try again.'
    else
      flash[:alert] = 'Please fix the validation errors and try again.'
    end

    action = options[:action] || action_name
    render "shared/turbo_resource_actions/#{action}",
           locals: { resource: resource },
           status: :unprocessable_entity
  end

end

class AdminProjectAccess
  def admin_notes
  end
end