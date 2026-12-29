module Api
  module V1
    class ApiController < ActionController::API
      include NormalizesPageParam

      before_action :init_presenter
      before_action :set_cache_headers

      rescue_from ActiveRecord::RecordNotFound, with: :record_not_found
      rescue_from Api::RecordNotFound, with: :record_not_found
      rescue_from Api::BadRequest, with: :bad_request
      rescue_from ActionController::ParameterMissing, with: :parameter_missing

      protected

      def set_cache_headers
        if Rails.env.production? || Rails.env.staging?
          if action_name != 'random'
            expires_in default_cache_expires_at, public: true
            headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains; preload'
          end

          headers['Access-Control-Allow-Origin'] = '*'
        end
      end

      def render_json(data, status: :ok)
        render json: data, status: status
      end

      def default_cache_expires_at
        # Default cache expiration: 24 hours
        24.hours
      end

      def record_not_found(exception)
        # Our own message is written for API clients and names the resource and
        # the valid range. ActiveRecord's default instead spells out the table
        # and columns of the failed lookup, which callers should not be shown.
        if exception.is_a?(::Api::RecordNotFound)
          message = exception.to_s
        else
          message = "The requested resource was not found."
          Rails.logger.info("API record not found: #{exception}")
        end

        render_json(
          {
            error: "Not Found",
            message: message
          },
          status: :not_found
        )
      end

      def bad_request(exception)
        render_json(
          {
            error: "Bad Request",
            message: exception.to_s
          },
          status: :bad_request
        )
      end

      def parameter_missing(exception)
        render_json(
          {
            error: "Bad Request",
            message: exception.message
          },
          status: :bad_request
        )
      end
    end
  end
end