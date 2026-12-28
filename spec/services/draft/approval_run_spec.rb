# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# Approving a translation's drafts with the Approve popup's checklist: the changelog, the
# downloadable resource, the downloader emails, the Tarteel JSON and the summary email.
RSpec.describe Draft::ApprovalRun do
  include DownloadFiles

  let(:english) { Language.find_by!(iso_code: 'en') }
  let(:resource) { Draft::TranslationTransfer.create_resource(name: 'Spec Approval', language: english) }
  let(:admin) { create_account(role: :admin) }
  let(:everything) do
    { 'refresh_downloads' => '1', 'notify_users' => '1', 'tarteel_export' => '1',
      'changelog_title' => 'Spec Approval updated',
      'changelog_text' => 'Imported the new version. This update changed {ayahs}.', }
  end
  let(:summary) { ActionMailer::Base.deliveries.last }

  def verse(key) = Verse.find_by!(verse_key: key)

  def live(key, text)
    v = verse(key)
    Translation.create!(resource_content_id: resource.id, verse_id: v.id, verse_key: key, text: text,
                        language_id: english.id, chapter_id: v.chapter_id, verse_number: v.verse_number,)
  end

  def draft(key, text)
    Draft::Translation.create!(resource_content: resource, verse: verse(key), draft_text: text, imported: false)
  end

  def steps(report) = report.steps.to_h { |step| [step.label, step.status] }

  # Outside this file the test environment delivers nothing (config/initializers/smtp.rb)
  around do |example|
    settings = [ActionMailer::Base.delivery_method, ActionMailer::Base.perform_deliveries]
    ActionMailer::Base.delivery_method = :test
    ActionMailer::Base.perform_deliveries = true
    example.run
  ensure
    ActionMailer::Base.delivery_method, ActionMailer::Base.perform_deliveries = settings
    ActionMailer::Base.deliveries.clear
  end

  before do
    # the hooks recount the whole resource and language; they are not what these examples are about
    allow_any_instance_of(DraftContent::ApproveDraftTranslationJob).to receive(:run_post_import_tasks)
    live('1:1', 'In the name of God')
    live('1:2', 'Praise be to God')
    draft('1:1', 'In the name of God')
    draft('1:2', 'All praise is for God')
    draft('1:3', 'The Most Gracious')
  end

  it 'approves the drafts, writes the changelog with the real count and emails the admin' do
    report = described_class.new(resource, admin, everything.slice('changelog_title', 'changelog_text')).call

    expect(report.stats).to include(updated: 1, created: 1, unchanged: 1)
    expect(Translation.find_by(resource_content_id: resource.id, verse_key: '1:2').text).to eq('All praise is for God')

    change_log = resource.change_logs.sole
    expect(change_log).to have_attributes(title: 'Spec Approval updated', published: true, user: admin)
    expect(change_log.excerpt).to eq('Imported the new version. This update changed 2 ayahs: 1:2 and 1:3.')

    expect(report.steps.map(&:label)).to eq(['Changelog', 'Drafts approved', 'Tarteel JSON', 'CDN upload',
                                             'Downloadable resource', 'Emails to people who downloaded it',])
    expect(steps(report)).to include('Changelog' => :done, 'Drafts approved' => :done,
                                     'Downloadable resource' => :skipped, 'Tarteel JSON' => :skipped,)
    expect(summary.to).to eq([admin.email])
    expect(summary.subject).to eq('Approved: Spec Approval, 2 ayahs updated')
    expect(summary.html_part.body.to_s).to include('Spec Approval updated', "/cms/resource_contents/#{resource.id}")
  end

  it 'publishes nothing when no ayah changed' do
    Draft::Translation.where(resource_content_id: resource.id).where.not(verse_id: verse('1:1').id).delete_all

    report = described_class.new(resource, admin, everything).call

    expect(resource.change_logs).to be_empty
    expect(steps(report).except('Drafts approved').values.uniq).to eq([:skipped])
    expect(report.steps.first.detail).to eq('Not published. No ayah changed, so there is nothing to publish')
    expect(summary.subject).to eq('Approved: Spec Approval, 0 ayahs updated')
  end

  it 'leaves no changelog and runs nothing else when the approval fails' do
    allow_any_instance_of(DraftContent::ApproveDraftTranslationJob).to receive(:import_data).and_raise('import broke')

    report = described_class.new(resource, admin, everything).call

    expect(resource.change_logs).to be_empty
    expect(steps(report)).to include('Changelog' => :skipped, 'Drafts approved' => :failed, 'Tarteel JSON' => :skipped,
                                     'Downloadable resource' => :skipped,)
    expect(summary.subject).to start_with('Needs attention: Spec Approval')
    expect(summary.html_part.body.to_s).to include('import broke', 'Approving the drafts')
  end

  context 'with a downloadable resource and the Tarteel tag' do
    let!(:downloadable) do
      DownloadableResource.create!(name: 'Spec Approval', resource_content: resource, resource_type: 'translation',
                                   cardinality_type: resource.cardinality_type, language: english, published: true,)
    end
    let(:cdn) { instance_double(TarteelCdn) }

    before do
      tag = Tag.find_or_create_by!(name: Draft::ApprovalChecklist::TARTEEL_TAG)
      ResourceTag.create!(tag: tag, resource: resource)
      allow(TarteelCdn).to receive(:new).and_return(cdn)
      allow(cdn).to receive(:upload) { |_path, name| "https://cdn.example.test/translations/#{name}" }
      allow_any_instance_of(DownloadableResource).to receive(:refresh_export!)
      allow_any_instance_of(DownloadableResource).to receive(:notify_users)
    end

    it 'runs every ticked step and records the exported version' do
      report = described_class.new(resource, admin, everything).call

      expect(steps(report).values.uniq).to eq([:done])
      export = report.export
      expect(export.format).to eq('Text chunks (new JSON)')
      expect(JSON.parse(File.read(export.path))['1:2']).to include('t' => ['All praise is for God'])
      expect(cdn).to have_received(:upload).with(export.path, export.file_name)

      resource.reload
      expect(resource.meta_value('exported-version')).to eq(export.version)
      expect(resource.meta_value('exported-tag')).to eq(export.key)
      expect(resource.updated_at.to_i).to eq(export.version)
      expect(summary.html_part.body.to_s).to include("https://cdn.example.test/translations/#{export.file_name}")
    ensure
      FileUtils.rm_f(report.export.path) if report&.export
    end

    it 'exports the nested array format when it is chosen' do
      report = described_class.new(resource, admin, everything.merge('tarteel_format' => 'nested_array')).call

      expect(report.export.format).to eq('Nested array (old JSON)')
      expect(JSON.parse(File.read(report.export.path)).dig(0, 1)).to eq('All praise is for God')
    ensure
      FileUtils.rm_f(report.export.path) if report&.export
    end

    it 'stops at the first step that fails and tells the admin' do
      allow(cdn).to receive(:upload).and_raise(TarteelCdn::NotConfigured, 'Set TARTEEL_CDN_BUCKET')

      report = described_class.new(resource, admin, everything).call

      expect(steps(report)).to eq('Changelog' => :done, 'Drafts approved' => :done, 'Tarteel JSON' => :done,
                                  'CDN upload' => :failed, 'Downloadable resource' => :skipped,
                                  'Emails to people who downloaded it' => :skipped,)
      expect(report.steps.last.detail).to eq('Not run, an earlier step failed')
      expect(resource.change_logs.count).to eq(1)
      expect(resource.reload.meta_value('exported-version')).to be_nil
      expect(summary.subject).to start_with('Needs attention: Spec Approval')
      expect(summary.html_part.body.to_s).to include('Set TARTEEL_CDN_BUCKET')
    ensure
      FileUtils.rm_f(report.export.path) if report&.export
    end

    it 'leaves out the steps that are not ticked' do
      report = described_class.new(resource, admin, everything.except('notify_users', 'tarteel_export')).call

      expect(steps(report)).to include('Downloadable resource' => :done,
                                       'Emails to people who downloaded it' => :skipped, 'Tarteel JSON' => :skipped,)
      expect(cdn).not_to have_received(:upload)
    end
  end
end
