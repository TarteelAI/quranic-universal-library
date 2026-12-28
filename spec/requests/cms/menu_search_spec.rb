# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# CMS Cmd+K menu search: every ActiveAdmin page renders a header trigger button and
# a Stimulus controller root that indexes the current user's authorized menu tree.
RSpec.describe 'CMS menu search', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  before { sign_in create_account(role: :admin) }

  it 'renders the menu search trigger in the header and controller mount in the body' do
    get '/cms'

    expect(response).to have_http_status(:ok)
    expect(response.body).to include('id="cms-menu-search-trigger"')
    expect(response.body).to include('data-cms-menu-search-trigger="true"')
    expect(response.body).to include('id="cms-menu-search" data-controller="cms-menu-search"')
  end
end
