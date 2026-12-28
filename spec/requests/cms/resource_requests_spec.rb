# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Resource requests in the CMS (/cms/resource_requests, app/admin/resource_requests.rb): editors
# review new requests, set the status and hide requests. Only admins reach it, because a request
# names its author.
RSpec.describe 'Resource requests in the CMS (/cms/resource_requests)', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:author) { create_account }
  let!(:resource_request) do
    ResourceRequest.create!(title: 'Spec Tafsir', description: 'For a study app.', resource_type: 'tafsir',
                            language: 'Bengali', user: author,).tap do |request|
      ResourceRequestVote.create!(resource_request: request, user: create_account)
    end
  end

  describe 'as an admin' do
    before { sign_in create_account(role: :admin) }

    it 'lists requests and shows one with the user who sent it' do
      get '/cms/resource_requests'
      expect(response).to have_http_status(:ok)
      expect(response.body).to include('Spec Tafsir')

      get "/cms/resource_requests/#{resource_request.id}"
      expect(response).to have_http_status(:ok)
      expect(response.body).to include(author.email)
    end

    it 'shows the source details, and the source files as downloads from the private service' do
      resource_request.update!(author: 'Salahuddin Yusuf', publisher: 'Darussalam', publishing_year: 1996,
                               license_details: 'Free to share with credit.',
                               source_url: 'https://example.test/ahsanul-bayan',)
      resource_request.source_uploads = [Rack::Test::UploadedFile.new(StringIO.new("%PDF-1.4\n%\xE2\xE3\n".b),
                                                                      'application/pdf',
                                                                      original_filename: 'ahsanul-bayan.pdf',)]
      resource_request.save!

      get "/cms/resource_requests/#{resource_request.id}"

      expect(response.body).to include('Salahuddin Yusuf', 'Darussalam', '1996', 'Free to share with credit.',
                                       'href="https://example.test/ahsanul-bayan"', 'ahsanul-bayan.pdf',)
      file = resource_request.source_files.sole
      expect(response.body).to include(rails_blob_path(file, disposition: 'attachment', only_path: true))
      expect(file.blob.service_name).to eq('test')
    end

    it 'sets the status and hides a request, and can improve its title and description' do
      get "/cms/resource_requests/#{resource_request.id}/edit"
      expect(response).to have_http_status(:ok)

      patch "/cms/resource_requests/#{resource_request.id}",
            params: { resource_request: { status: 'planned', hidden: '1', title: 'Changed', description: 'Better.' } }

      expect(response).to redirect_to("/cms/resource_requests/#{resource_request.id}")
      expect(resource_request.reload).to have_attributes(status: 'planned', hidden: true, title: 'Changed',
                                                         description: 'Better.',)
    end

    it 'lists the requests awaiting review and approves one from its page, which lists it publicly' do
      ResourceRequest.create!(title: 'Spec listed', description: 'Reviewed.', resource_type: 'tafsir',
                              reviewed: true,)

      get '/cms/resource_requests', params: { scope: 'awaiting_review' }
      expect(response.body).to include('Spec Tafsir')
      expect(response.body).not_to include('Spec listed')
      get "/cms/resource_requests/#{resource_request.id}"
      expect(response.body).to include("/cms/resource_requests/#{resource_request.id}/approve")

      put "/cms/resource_requests/#{resource_request.id}/approve"

      expect(response).to redirect_to("/cms/resource_requests/#{resource_request.id}")
      expect(resource_request.reload.reviewed).to be(true)
      expect(ResourceRequest.visible).to include(resource_request)
    end

    it 'approves or hides several requests at once' do
      other = ResourceRequest.create!(title: 'Spec other', description: 'Other.', resource_type: 'tafsir')

      post '/cms/resource_requests/batch_action',
           params: { batch_action: 'approve', collection_selection: [resource_request.id, other.id] }
      expect([resource_request.reload.reviewed, other.reload.reviewed]).to eq([true, true])

      post '/cms/resource_requests/batch_action', params: { batch_action: 'hide', collection_selection: [other.id] }
      expect([resource_request.reload.hidden, other.reload.hidden]).to eq([false, true])
    end

    it 'refuses a status that is not in the list' do
      patch "/cms/resource_requests/#{resource_request.id}", params: { resource_request: { status: 'shipped' } }

      expect(response).to have_http_status(:ok)
      expect(resource_request.reload.status).to eq('open')
    end
  end

  describe 'as a signed-in user who is not an admin' do
    before { sign_in create_account }

    it 'cannot reach the list or a request, or change one' do
      get '/cms/resource_requests'
      expect(response).to have_http_status(:redirect)
      expect(response.location).not_to include('/cms/resource_requests')

      get "/cms/resource_requests/#{resource_request.id}"
      expect(response).to have_http_status(:redirect)

      patch "/cms/resource_requests/#{resource_request.id}",
            params: { resource_request: { status: 'planned', hidden: '1', reviewed: '1' } }
      put "/cms/resource_requests/#{resource_request.id}/approve"
      post '/cms/resource_requests/batch_action',
           params: { batch_action: 'approve', collection_selection: [resource_request.id] }
      expect(resource_request.reload).to have_attributes(status: 'open', hidden: false, reviewed: false)
    end
  end

  describe 'as a moderator' do
    before { sign_in create_account(role: :moderator) }

    it 'cannot reach the list' do
      get '/cms/resource_requests'
      expect(response).to have_http_status(:redirect)
      expect(response.location).not_to include('/cms/resource_requests')
    end
  end

  it 'sends an anonymous visitor to sign-in' do
    get '/cms/resource_requests'
    expect(response).to redirect_to('/users/sign_in')
  end
end
