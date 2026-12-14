# frozen_string_literal: true

# The CMS (ActiveAdmin, through inherited_resources) submits forms with Turbo. Turbo only shows
# the answer to a form submission when it is a redirect or an error status, so a form that fails
# validation renders with 422 instead of 200, and a successful one redirects with 303.
ActionController::Responder.error_status = :unprocessable_entity
ActionController::Responder.redirect_status = :see_other
