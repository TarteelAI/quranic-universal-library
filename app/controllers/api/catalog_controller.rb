# frozen_string_literal: true

module Api
  # Public catalog JSON (Catalog::PublicApi), independent of QUL_PAGE_GROUPS.
  # Shared caches serve cached copies until TTL (s-maxage + stale-while-revalidate: 5 min for
  # manifest.json, 24h for the rest) and revalidate via ETag (Catalog::PublicApi.freshness);
  # download counters do not rotate the ETag. Unpublished resources or wrong types return JSON 404.
  class CatalogController < EdgeCachedController
    MANIFEST_MAX_AGE = 1.minute
    MANIFEST_SHARED_MAX_AGE = 5.minutes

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
      render_fresh(max_age: MANIFEST_MAX_AGE, shared_max_age: MANIFEST_SHARED_MAX_AGE, &:manifest)
    end

    private

    def render_fresh(**cache)
      render json: yield(Catalog::PublicApi.new) if stale_for_everyone?(Catalog::PublicApi.freshness, **cache)
    end
  end
end
