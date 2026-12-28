# frozen_string_literal: true

# Base controller for the Inertia pages in app/frontend/pages (InertiaPages). AGENTS.md
# ("Conventions for a new page") describes how pages use it.
class InertiaController < ApplicationController
  include InertiaPages
end
