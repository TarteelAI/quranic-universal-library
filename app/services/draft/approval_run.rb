# frozen_string_literal: true

module Draft
  # Approves the drafts of a translation or tafsir and runs the follow-up steps the admin ticked
  # in the Approve popup (Draft::ApprovalChecklist), in this order: the changelog, the re-export
  # of the downloadable resource, the email to the people who downloaded it, the Tarteel JSON
  # export and its upload to the CDN. It ends with one email to the admin that says what each
  # step did (DraftApprovalMailer).
  #
  # A step that fails is reported in the email and the steps that do not need it still run. When
  # the approval changed no ayah, nothing else runs.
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

    def call
      follow_up if approve
      report
    ensure
      DraftApprovalMailer.summary(report).deliver_now
    end

    private

    def approve
      step('Drafts approved') do
        report.stats = approve_job.perform_now(resource.id)
        stats = report.stats
        "#{stats[:updated]} updated, #{stats[:created]} added, #{stats[:unchanged]} unchanged (ayahs)"
      end
    end

    def approve_job
      resource.tafsir? ? DraftContent::ApproveDraftTafsirJob : DraftContent::ApproveDraftTranslationJob
    end

    def follow_up
      if report.changed_count.zero?
        skip('Follow-up steps', 'No ayah changed, so there is nothing to publish')
        return
      end

      create_change_log
      notify_users(refresh_downloads)
      tarteel_export
    end

    def create_change_log
      step('Changelog') do
        text = ApprovalChecklist.changelog_text(options['changelog_text'].presence || @checklist.default_text,
                                                report.stats,)
        report.change_log = ChangeLog.create!(
          user: user, resource_content: resource, published: true,
          title: options['changelog_title'].presence || @checklist.default_title,
          excerpt: text, text: "<p>#{ERB::Util.html_escape(text)}</p>",
        )
        'Published'
      end
    end

    # True when the files were re-exported
    def refresh_downloads
      label = 'Downloadable resource'
      return skip(label, 'Not selected') unless ticked?('refresh_downloads')

      downloadable = @checklist.downloadable
      return skip(label, 'This resource has no downloadable resource') unless downloadable

      step(label) do
        downloadable.refresh_export!(false)
        report.downloadable = downloadable
        "#{downloadable.downloadable_files.count} files re-exported"
      end
    end

    def notify_users(refreshed)
      label = 'Emails to people who downloaded it'
      return skip(label, 'Not selected') unless ticked?('notify_users')
      return skip(label, 'The downloadable resource was not re-exported') unless refreshed

      step(label) do
        count = @checklist.downloaders_count
        report.downloadable.notify_users
        "#{count} #{'user'.pluralize(count)}"
      end
    end

    def tarteel_export
      label = 'Tarteel JSON'
      return skip(label, 'Not selected') unless ticked?('tarteel_export')
      return skip(label, "This resource has no #{ApprovalChecklist::TARTEEL_TAG} tag") unless @checklist.tarteel?

      export = TarteelExport.new(resource, user: user, format: options['tarteel_format'])
      exported = step(label) { export_detail(report.export = export.export) }
      return skip('CDN upload', 'The Tarteel JSON was not exported') unless exported

      step('CDN upload') { export.upload.url }
    end

    def export_detail(result)
      [result.format, ActiveSupport::NumberHelper.number_to_human_size(result.byte_size)].compact.join(', ')
    end

    def ticked?(name)
      ActiveModel::Type::Boolean.new.cast(options[name]) == true
    end

    # Runs one step and records how it went; true when it worked. The block returns the detail.
    def step(label)
      report.steps << Step.new(label: label, status: :done, detail: yield)
      true
    rescue StandardError => e
      Sentry.capture_exception(e, extra: { resource_content_id: resource.id, step: label })
      report.steps << Step.new(label: label, status: :failed, detail: e.message.to_s.truncate(300))
      false
    end

    def skip(label, reason)
      report.steps << Step.new(label: label, status: :skipped, detail: reason)
      nil
    end
  end
end
