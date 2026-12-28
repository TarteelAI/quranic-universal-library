# frozen_string_literal: true

module Draft
  # Approves the drafts of a translation or tafsir and runs the follow-up steps the admin ticked
  # in the Approve popup (Draft::ApprovalChecklist), in this order:
  #
  #   1. the changelog is published
  #   2. the drafts are approved
  #   3. the Tarteel JSON is exported and uploaded to the CDN
  #   4. the downloadable resource is re-exported and the people who downloaded it are emailed
  #   5. the admin gets one email that says what each step did (DraftApprovalMailer)
  #
  # The first step that fails stops the run: the later steps are not run, the admin still gets
  # the email, and nothing is retried. The changelog and the approval are saved together, so a
  # failed approval, or one that changes no ayah, leaves no changelog and nothing else runs.
  #
  # options (string keys, from the popup's form): changelog_title, changelog_text,
  # refresh_downloads, notify_users, tarteel_export, tarteel_format.
  class ApprovalRun
    Step = Struct.new(:label, :status, :detail, keyword_init: true)
    Report = Struct.new(:resource, :user, :stats, :steps, :change_log, :downloadable, :export, keyword_init: true) do
      def changed_count
        stats ? stats[:updated] + stats[:created] : 0
      end

      def failed?
        steps.any? { |step| step.status == :failed }
      end
    end

    attr_reader :resource, :user, :options, :report

    def initialize(resource, user, options = {})
      @resource = resource
      @user = user
      @options = options.to_h.stringify_keys
      @checklist = ApprovalChecklist.new(resource)
      @report = Report.new(resource: resource, user: user, steps: [])
    end

    STEPS = {
      publish_change_log: 'Changelog',
      approve: 'Drafts approved',
      tarteel_export: 'Tarteel JSON',
      tarteel_upload: 'CDN upload',
      refresh_downloads: 'Downloadable resource',
      notify_users: 'Emails to people who downloaded it',
    }.freeze
    FAILED = 'Not run, an earlier step failed'
    NOTHING_CHANGED = 'No ayah changed, so there is nothing to publish'

    def call
      publish_and_approve
      (STEPS.keys - [:publish_change_log, :approve]).each do |name|
        @stopped ? skip(STEPS[name], @stopped) : send(name, STEPS[name])
      end
      report
    ensure
      DraftApprovalMailer.summary(report).deliver_now
    end

    private

    # The changelog row is written first and kept only when the approval that follows works and
    # changes an ayah. Its text gets the real count once the approval has run.
    def publish_and_approve
      ChangeLog.transaction(requires_new: true) do
        publish_change_log
        @stopped ? skip(STEPS[:approve], @stopped) : approve
        next if report.changed_count.positive?

        @stopped ||= NOTHING_CHANGED
        withdraw_change_log
        raise ActiveRecord::Rollback
      end
    end

    def publish_change_log
      step(STEPS[:publish_change_log]) do
        report.change_log = ChangeLog.create!(
          user: user, resource_content: resource, published: true, text: change_log_template,
          title: options['changelog_title'].presence || @checklist.default_title, excerpt: change_log_template,
        )
        'Published'
      end
    end

    def change_log_template
      options['changelog_text'].presence || @checklist.default_text
    end

    def approve
      step(STEPS[:approve]) do
        stats = report.stats = approve_job.perform_now(resource.id)
        text = ApprovalChecklist.changelog_text(change_log_template, stats)
        report.change_log.update!(excerpt: text, text: "<p>#{ERB::Util.html_escape(text)}</p>")
        "#{stats[:updated]} updated, #{stats[:created]} added, #{stats[:unchanged]} unchanged (ayahs)"
      end
    end

    def approve_job
      resource.tafsir? ? DraftContent::ApproveDraftTafsirJob : DraftContent::ApproveDraftTranslationJob
    end

    def withdraw_change_log
      return unless report.change_log

      report.change_log = nil
      published = report.steps.find { |step| step.label == STEPS[:publish_change_log] }
      published.status = :skipped
      published.detail = "Not published. #{@stopped}"
    end

    def tarteel_export(label)
      return skip(label, 'Not selected') unless ticked?('tarteel_export')
      return skip(label, "This resource has no #{ApprovalChecklist::TARTEEL_TAG} tag") unless @checklist.tarteel?

      @export = TarteelExport.new(resource, user: user, format: options['tarteel_format'])
      step(label) do
        result = report.export = @export.export
        [result.format, ActiveSupport::NumberHelper.number_to_human_size(result.byte_size)].compact.join(', ')
      end
    end

    def tarteel_upload(label)
      return skip(label, 'No Tarteel JSON to upload') unless report.export

      step(label) { @export.upload.url }
    end

    def refresh_downloads(label)
      return skip(label, 'Not selected') unless ticked?('refresh_downloads')

      downloadable = @checklist.downloadable
      return skip(label, 'This resource has no downloadable resource') unless downloadable

      step(label) do
        downloadable.refresh_export!(false)
        report.downloadable = downloadable
        "#{downloadable.downloadable_files.count} files re-exported"
      end
    end

    def notify_users(label)
      return skip(label, 'Not selected') unless ticked?('notify_users')
      return skip(label, 'The downloadable resource was not re-exported') unless report.downloadable

      step(label) do
        count = @checklist.downloaders_count
        report.downloadable.notify_users
        "#{count} #{'user'.pluralize(count)}"
      end
    end

    def ticked?(name)
      ActiveModel::Type::Boolean.new.cast(options[name]) == true
    end

    # Runs one step and records how it went; true when it worked. The block returns the detail.
    # A step that fails stops the run.
    def step(label)
      report.steps << Step.new(label: label, status: :done, detail: yield)
      true
    rescue StandardError => e
      Sentry.capture_exception(e, extra: { resource_content_id: resource.id, step: label })
      report.steps << Step.new(label: label, status: :failed, detail: e.message.to_s.truncate(300))
      @stopped = FAILED
      false
    end

    def skip(label, reason)
      report.steps << Step.new(label: label, status: :skipped, detail: reason)
      nil
    end
  end
end
