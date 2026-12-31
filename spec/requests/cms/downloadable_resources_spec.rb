# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The CMS names a resource by its plain `name`. ActiveAdmin labels a record with `display_name`
# first, so the model must not answer it: the computed display name loads the whole catalog.
RSpec.describe 'Downloadable resources in the CMS (/cms/downloadable_resources)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers
  include ActiveJob::TestHelper

  let(:resource) { DownloadableResource.where.not(name: [nil, '']).first }

  before { sign_in create_account(role: :super_admin) }

  it 'labels a resource with its name without loading the catalog' do
    expect(resource).not_to respond_to(:display_name)
    expect(Catalog::Derived).not_to receive(:current)

    get "/cms/downloadable_resources/#{resource.id}"
    expect(response).to have_http_status(:ok)
    expect(response.body).to include("<title>#{ERB::Util.html_escape(resource.name)}")

    get '/cms/downloadable_files', params: { q: { downloadable_resource_id_eq: resource.id } }
    expect(response).to have_http_status(:ok)
  end

  describe 'refreshing the downloads' do
    let(:resource) { create_download_resource }
    let(:downloader) { create_account }

    before do
      allow(Exporter::DownloadableResources).to receive(:new)
        .and_return(instance_double(Exporter::DownloadableResources, export_tafsirs: nil))
      create_download_file(resource).track_download(downloader)
    end

    # Runs the refresh job, and leaves the emails it sends in the queue
    def refresh(notify_users)
      perform_enqueued_jobs(only: AsyncResourceActionJob) do
        put "/cms/downloadable_resources/#{resource.id}/refresh_downloads", params: { notify_users: }
      end
    end

    it 'emails the users who downloaded it when the box is ticked' do
      expect { refresh('1') }.to have_enqueued_mail(DownloadableResourceMailer, :new_update)
        .with(resource, downloader, nil)
    end

    it 'emails nobody when the box is not ticked' do
      expect { refresh('0') }.not_to have_enqueued_mail(DownloadableResourceMailer, :new_update)
      expect(response).to redirect_to("/cms/downloadable_resources/#{resource.to_param}")
      expect(Exporter::DownloadableResources).to have_received(:new)
    end
  end
end
