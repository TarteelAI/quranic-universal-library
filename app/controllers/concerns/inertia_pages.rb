# frozen_string_literal: true

# The layout, shared props, page_meta and 404 page of the Inertia pages. The Devise controllers
# include it directly, since they must inherit Devise's controllers.
module InertiaPages
  extend ActiveSupport::Concern

  included do
    include Alba::Inertia::Controller

    layout 'inertia'

    inertia_share { SharedPropsResource.new(shared_props).to_inertia }

    rescue_from ActiveRecord::RecordNotFound, with: :render_not_found
  end

  private

  def shared_props
    { auth: { user: current_user }, nav: SiteNav.new(tools: helpers.developer_tools) }
  end

  def page_meta(**options)
    PageMeta.new(path: request.path, **options).tags
  end

  def render_not_found
    render_inertia 'errors/ErrorPage',
                   serializer: ErrorPageResource,
                   locals: { status: 404 },
                   status: :not_found,
                   meta: page_meta(title: 'Page not found - QUL', robots: 'noindex')
  end
end
