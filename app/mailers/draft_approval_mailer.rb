# frozen_string_literal: true

# The email an admin gets when the drafts they approved are live and the follow-up steps have run
class DraftApprovalMailer < ApplicationMailer
  # report: Draft::ApprovalRun::Report
  def summary(report)
    @report = report
    @resource = report.resource
    @user = report.user
    count = report.changed_count
    state = report.failed? ? 'Needs attention' : 'Approved'
    @subject = "#{state}: #{@resource.name}, #{count} #{'ayah'.pluralize(count)} updated"

    mail to: @user.email, subject: @subject
  end
end
