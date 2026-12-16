# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The write paths of resource requests (`requests` page group, Requests::RequestsController):
# POST /requests creates a request, POST /requests/:id/vote votes and DELETE /requests/:id/vote
# takes the vote back. Each needs a signed-in user and enqueues nothing.
RSpec.describe 'Request writes (POST /requests, POST and DELETE /requests/:id/vote)', type: :request do
  include DownloadFiles
  include ActiveJob::TestHelper
  include Devise::Test::IntegrationHelpers

  let(:inertia_headers) { { 'X-Inertia' => 'true', 'Referer' => 'http://localhost/resources/translation' } }
  let(:valid_request) do
    { title: 'Tafsir Ahsanul Bayan', description: 'For a Bengali study app.', resource_type: 'tafsir',
      language: 'Bengali', author: 'Salahuddin Yusuf', }
  end
  let(:author) { create_account }
  let!(:resource_request) { ResourceRequest.create!(valid_request.merge(user: author, reviewed: true)) }

  def submit(fields, headers: inertia_headers)
    post '/requests', params: { request: fields }, headers: headers
  end

  def vote(target = resource_request, headers: inertia_headers)
    post "/requests/#{target.id}/vote", headers: headers
  end

  def unvote(target = resource_request, headers: inertia_headers)
    delete "/requests/#{target.id}/vote", headers: headers
  end

  def row_counts
    [ResourceRequest.count, ResourceRequestVote.count]
  end

  describe 'with the requests page group on', page_groups: ['catalog', 'requests'] do
    describe 'an anonymous visitor' do
      let!(:existing_vote) { ResourceRequestVote.create!(resource_request: resource_request, user: create_account) }

      it 'cannot create a request: an Inertia post gets a full visit to sign-in that returns to the page' do
        expect { submit(valid_request) }.not_to change(self, :row_counts)

        expect(response).to have_http_status(:conflict)
        expect(response.headers['X-Inertia-Location'])
          .to eq('/users/sign_in?user_return_to=%2Fresources%2Ftranslation')
      end

      it 'cannot create a request with a plain form post' do
        expect { submit(valid_request, headers: {}) }.not_to change(self, :row_counts)

        expect(response).to redirect_to('/users/sign_in')
      end

      it 'cannot vote' do
        expect { vote }.not_to change(self, :row_counts)

        expect(response).to have_http_status(:conflict)
      end

      it 'cannot take a vote back' do
        expect { unvote }.not_to change(self, :row_counts)

        expect(response).to have_http_status(:conflict)
        expect(existing_vote.reload).to be_persisted
      end

      it 'is not sent back to another site after sign-in' do
        submit(valid_request, headers: inertia_headers.merge('Referer' => 'https://example.test/elsewhere'))

        expect(response.headers['X-Inertia-Location']).to eq('/users/sign_in')
      end

      it 'keeps a Referer that is only a path as the return path' do
        submit(valid_request, headers: inertia_headers.merge('Referer' => '/resources/tafsir?language=bn'))

        expect(response.headers['X-Inertia-Location'])
          .to eq('/users/sign_in?user_return_to=%2Fresources%2Ftafsir%3Flanguage%3Dbn')
      end
    end

    describe 'a signed-in user creating a request' do
      let(:user) { create_account }

      before { sign_in user }

      it 'makes one open row awaiting review with the user as author and goes back to the page' do
        expect { submit(valid_request.merge(status: 'added', hidden: '1', reviewed: '1')) }
          .to change(ResourceRequest, :count).by(1)

        expect(response).to redirect_to('/resources/translation')
        expect(ResourceRequest.last).to have_attributes(
          title: 'Tafsir Ahsanul Bayan', description: 'For a Bengali study app.', resource_type: 'tafsir',
          language: 'Bengali', status: 'open', hidden: false, reviewed: false, user: user,
        )
      end

      it 'makes a request an admin sends reviewed at once' do
        sign_in create_account(role: :admin)

        expect { submit(valid_request) }.to change(ResourceRequest, :count).by(1)
        expect(ResourceRequest.last.reviewed).to be(true)
      end

      it 'takes the JSON body Inertia sends and stores no language when none is given' do
        expect do
          post '/requests', params: { request: valid_request.merge(language: ' ') }.to_json,
                            headers: inertia_headers.merge('Content-Type' => 'application/json')
        end.to change(ResourceRequest, :count).by(1)

        expect(ResourceRequest.last.language).to be_nil
      end

      it 'makes no row for invalid input and returns the errors as Inertia props' do
        invalid = { title: ' ', description: '', resource_type: 'hadith', language: 'x' * 61 }

        expect { submit(invalid) }.not_to change(ResourceRequest, :count)

        expect(response).to redirect_to('/resources/translation')
        follow_redirect!(headers: inertia_headers)
        expect(inertia.props[:errors]).to eq(
          'title' => ["Title can't be blank"],
          'description' => ["Description can't be blank"],
          'resource_type' => ['Resource type must be chosen from the list'],
          'language' => ['Language is too long (maximum is 60 characters)'],
        )
      end

      it 'refuses a request without the XSRF token' do
        original = ActionController::Base.allow_forgery_protection
        ActionController::Base.allow_forgery_protection = true

        expect { submit(valid_request) }.not_to change(ResourceRequest, :count)
        expect(response).to have_http_status(:unprocessable_content)
      ensure
        ActionController::Base.allow_forgery_protection = original
      end

      describe 'the source details' do
        def upload(name, bytes)
          Rack::Test::UploadedFile.new(StringIO.new(bytes), 'application/octet-stream', original_filename: name)
        end

        let(:pdf) { upload('tafsir.pdf', "%PDF-1.4\n%\xE2\xE3\n1 0 obj<<>>endobj\n".b) }
        let(:font_file) { upload('nastaliq.woff2', "wOF2\x00\x01\x00\x00".b + ("\0" * 60)) }
        let(:text) { upload('notes.txt', 'Bismillah, plain text.') }

        it 'stores the details of a written work and its source files, typed by their bytes, enqueueing nothing' do
          clear_enqueued_jobs # the account's welcome email
          expect do
            submit(valid_request.merge(book_name: 'Ahsanul Bayan', publisher: 'Darussalam', publishing_year: '1996',
                                       license_details: 'Free to share with credit.',
                                       source_url: 'https://example.test/ahsanul-bayan', source_files: [pdf, text],))
          end.to change(ResourceRequest, :count).by(1)

          request = ResourceRequest.last
          expect(request).to have_attributes(author: 'Salahuddin Yusuf', book_name: 'Ahsanul Bayan',
                                             publisher: 'Darussalam', publishing_year: 1996,
                                             license_details: 'Free to share with credit.',
                                             source_url: 'https://example.test/ahsanul-bayan',)
          expect(request.source_files.map { |file| [file.filename.to_s, file.content_type] })
            .to contain_exactly(['tafsir.pdf', 'application/pdf'], ['notes.txt', 'text/plain'])
          expect(request.source_files.map(&:blob)).to all(have_attributes(service_name: 'test'))
          expect(enqueued_jobs).to be_empty
        end

        it 'needs the author of a translation, tafsir or surah info, and not of other types' do
          ['translation', 'tafsir', 'surah-info'].each do |resource_type|
            expect { submit(valid_request.merge(resource_type:, author: ' ')) }.not_to change(ResourceRequest, :count)
            follow_redirect!(headers: inertia_headers)
            expect(inertia.props[:errors]).to eq('author' => ["Author can't be blank"]), resource_type
          end

          expect { submit(valid_request.merge(resource_type: 'other', author: '')) }
            .to change(ResourceRequest, :count).by(1)
        end

        it 'keeps no book details for a type that does not ask for them' do
          submit(valid_request.merge(resource_type: 'morphology', book_name: 'A book', publishing_year: '2001'))

          expect(ResourceRequest.last).to have_attributes(author: nil, book_name: nil, publishing_year: nil)
        end

        it 'needs a file or a link for a font' do
          font = valid_request.merge(resource_type: 'font', title: 'Nastaliq font')
          expect { submit(font) }.not_to change(ResourceRequest, :count)
          follow_redirect!(headers: inertia_headers)
          expect(inertia.props[:errors]).to eq('source_files' => ['Source files or a link is needed for a font'])

          expect { submit(font.merge(source_files: [font_file])) }.to change(ResourceRequest, :count).by(1)
          expect(ResourceRequest.last.source_files.sole.content_type).to eq('font/woff2')
          expect { submit(font.merge(source_url: 'https://example.test/nastaliq')) }
            .to change(ResourceRequest, :count).by(1)
        end

        let(:type_message) { 'must be PDF, Word, text or font files (TTF, OTF, WOFF, WOFF2)' }

        it 'refuses a file that is not a document or a font, whatever its name, and a link that is not a web address' do
          program = upload('tafsir.pdf', "MZ\x90\x00".b + ("\0" * 60))
          binary = upload('notes.txt', "\x7FELF\x02\x01".b + ("\0" * 60))

          file_error = { 'source_files' => ["Source files #{type_message}"] }
          link_error = { 'source_url' => ['Source url must be a web address starting with http:// or https://'] }
          # One invalid field a request, so each check is shown to refuse on its own.
          [[{ source_files: [program] }, file_error], [{ source_files: [binary] }, file_error],
           [{ source_url: 'javascript:alert(1)' }, link_error],].each do |fields, errors|
            expect { submit(valid_request.merge(fields)) }.not_to change(ResourceRequest, :count)
            follow_redirect!(headers: inertia_headers)
            expect(inertia.props[:errors]).to eq(errors)
          end
          request = ResourceRequest.new(valid_request.merge(source_url: 'ftp://example.test/x'))
          expect(request).not_to be_valid
          expect(request.errors[:source_url]).to eq(['must be a web address starting with http:// or https://'])
        end

        it 'types a file by its bytes, using the name only for Word and text' do
          request = ResourceRequest.new(valid_request)
          request.source_uploads = [
            upload('old.doc', "\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1".b + ("\0" * 504)),
            upload('latin1.txt', "\xC3\x28 latin1 \xE9".b),
            upload('noise.pdf', "\x00\x01\x02\x03".b * 30),
            upload('archive.docx', "PK\x03\x04".b + ("\0" * 60)),
            # A package whose Word part lies past the bytes Marcel reads is still Word by its name.
            upload('late.docx', "PK\x03\x04".b + ("\0" * 8000) + 'word/document.xml'.b),
          ]

          expect(request.source_files.map { |file| [file.filename.to_s, file.content_type] }).to eq(
            [['old.doc', 'application/msword'], ['latin1.txt', 'application/octet-stream'],
             ['noise.pdf', 'application/octet-stream'], ['archive.docx', 'application/zip'],
             ['late.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],],
          )
          expect(request).not_to be_valid
        end

        it 'refuses more than five files, a file over 10 MB and a year in the future' do
          files = Array.new(6) { |n| upload("part-#{n}.txt", 'text') }
          big = upload('big.pdf', "%PDF-1.4\n".b + ('0' * 10.megabytes))

          expect do
            submit(valid_request.merge(source_files: files))
            submit(valid_request.merge(source_files: [big]))
            submit(valid_request.merge(publishing_year: (Date.current.year + 1).to_s))
          end.not_to change(ResourceRequest, :count)

          request = ResourceRequest.new(valid_request)
          request.source_uploads = files
          request.validate
          expect(request.errors[:source_files]).to eq(['can be at most 5 files'])
          request = ResourceRequest.new(valid_request)
          request.source_uploads = [big]
          request.validate
          expect(request.errors[:source_files]).to eq(['must each be 10 MB or smaller'])
        end
      end

      describe 'the daily limit' do
        include ActiveSupport::Testing::TimeHelpers

        let(:limit_error) { { 'base' => ['You can send at most 5 requests a day. Try again tomorrow.'] } }

        it 'refuses a sixth request on the same day with a message, and takes the first one of the next day' do
          travel_to Time.zone.parse('2026-11-13 00:05') do
            5.times { |n| submit(valid_request.merge(title: "Request #{n}")) }
          end
          expect(ResourceRequest.where(user: user).count).to eq(5)

          travel_to Time.zone.parse('2026-11-13 23:55') do
            expect { submit(valid_request.merge(title: 'Request 6')) }.not_to change(ResourceRequest, :count)

            follow_redirect!(headers: inertia_headers)
            expect(inertia.props[:errors]).to eq(limit_error)
          end

          travel_to Time.zone.parse('2026-11-14 00:05') do
            expect { submit(valid_request.merge(title: 'Request 6')) }.to change(ResourceRequest, :count).by(1)
          end
        end

        it "counts only the user's own rows" do
          5.times { |n| ResourceRequest.create!(valid_request.merge(title: "Other #{n}", user: author)) }

          expect { submit(valid_request) }.to change(ResourceRequest, :count).by(1)
        end
      end
    end

    describe 'a signed-in user voting' do
      let(:user) { create_account }

      before { sign_in user }

      it 'adds one vote and goes back to the page' do
        expect { vote }.to change(ResourceRequestVote, :count).by(1)

        expect(response).to redirect_to('/resources/translation')
        expect(resource_request.votes.sole.user).to eq(user)
      end

      it 'changes nothing on a second vote' do
        vote

        expect { vote }.not_to change(self, :row_counts)
        expect(response).to redirect_to('/resources/translation')
      end

      it 'changes nothing when a vote of the same user was stored in the meantime, as when two votes race' do
        ResourceRequestVote.create!(resource_request: resource_request, user: user)

        expect { vote }.not_to change(self, :row_counts)
        expect(response).to redirect_to('/resources/translation')
      end

      it 'is held by the unique index (resource_request_id, user_id), not by a check before the insert' do
        ResourceRequestVote.create!(resource_request: resource_request, user: user)

        expect { ResourceRequestVote.create!(resource_request: resource_request, user: user) }
          .to raise_error(ActiveRecord::RecordNotUnique, /index_resource_request_votes_unique/)
      end

      it "takes back exactly the user's own vote" do
        other_vote = ResourceRequestVote.create!(resource_request: resource_request, user: create_account)
        other_request = ResourceRequest.create!(valid_request.merge(title: 'Other request', user: author,
                                                                    reviewed: true,))
        vote
        vote(other_request)

        expect { unvote }.to change(ResourceRequestVote, :count).by(-1)

        expect(response).to redirect_to('/resources/translation')
        expect(resource_request.votes.reload).to eq([other_vote])
        expect(other_request.votes.sole.user).to eq(user)
      end

      it 'changes nothing when taking back a vote the user does not have' do
        ResourceRequestVote.create!(resource_request: resource_request, user: create_account)

        expect { unvote }.not_to change(self, :row_counts)
      end

      it 'cannot vote on a hidden request, one awaiting review or one that does not exist' do
        resource_request.update!(hidden: true)

        expect { vote }.not_to change(self, :row_counts)
        expect(response).to have_http_status(:not_found)

        resource_request.update!(hidden: false, reviewed: false)
        expect { vote }.not_to change(self, :row_counts)
        expect(response).to have_http_status(:not_found)

        post "/requests/#{ResourceRequest.maximum(:id) + 1}/vote", headers: inertia_headers
        expect(response).to have_http_status(:not_found)
      end
    end

    it 'enqueues no job and sends no mail on any write' do
      sign_in create_account
      deliveries = ActionMailer::Base.deliveries.size

      expect do
        submit(valid_request)
        vote
        unvote
      end.not_to have_enqueued_job

      expect(response).to redirect_to('/resources/translation')
      expect(ActionMailer::Base.deliveries.size).to eq(deliveries)
    end
  end

  describe 'with the requests page group off', page_groups: ['home', 'catalog', 'apps', 'content', 'start'] do
    it 'has no write routes' do
      sign_in create_account

      expect { submit(valid_request) }.not_to change(self, :row_counts)
      expect(response).to have_http_status(:not_found)

      expect { vote }.not_to change(self, :row_counts)
      expect(response).to have_http_status(:not_found)

      unvote
      expect(response).to have_http_status(:not_found)
    end
  end
end
