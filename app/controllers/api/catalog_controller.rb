# frozen_string_literal: true

module Api
  # The public catalog JSON (Catalog::PublicApi), whatever QUL_PAGE_GROUPS says: the published
  # catalog, one resource in full, the starter kits, the guided setup and the download manifest.
  # Shared caches keep each answer until the catalog, a published file's blob, a changelog entry,
  # a licence or the build changes (Catalog::PublicApi.freshness); a download does not change it.
  # An unpublished resource or a wrong type is a JSON 404.
  class CatalogController < EdgeCachedController
    rescue_from ActiveRecord::RecordNotFound, with: -> { render json: { error: 'not_found' }, status: :not_found }

    def index
      render_fresh(&:index)
    end

    def resource
      resource = Catalog::ResourcePage.find(params.expect(:slug))
      raise ActiveRecord::RecordNotFound unless resource.resource_type == params[:type] &&
                                                resource.to_param == params[:slug]

      render_fresh { |api| api.resource(resource) }
    end

    def kits
      render_fresh(&:kits)
    end

    def setup
      render_fresh(&:setup)
    end

    def manifest
      render_fresh(&:manifest)
    end

    private

    def render_fresh
      render json: yield(Catalog::PublicApi.new) if stale_for_everyone?(Catalog::PublicApi.freshness)
    end
  end
end
