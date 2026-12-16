# frozen_string_literal: true

module Account
  # Removes a user's own account (DELETE /profile). The user confirms by typing their email again;
  # it must match the account's email, ignoring case and surrounding spaces.
  #
  # What goes and what stays:
  # - The user row, their download rows (`user_downloads`) and their edit-access rows
  #   (`user_projects`) are deleted, and their votes on resource requests by the database
  #   (ON DELETE CASCADE).
  # - Their downloads stay counted: each row's count moves from the file's `download_count` to its
  #   `anonymous_download_count`, so `DownloadableFile#total_download_count` does not change and the
  #   next signed-in download, which sums `user_downloads` again, does not lower it.
  # - Resource requests and apps they sent stay, without an author (ON DELETE SET NULL).
  #   Contributions (PaperTrail versions, draft rows) keep the id of a user that no longer exists.
  #
  # Staff (admins, moderators and the super admin) cannot delete their own account here: another
  # admin removes it in the CMS, once their CMS work has an owner.
  class Deletion
    STAFF_ROLES = ['super_admin', 'admin', 'moderator'].freeze
    NOTICE = 'Your account has been deleted.'

    attr_reader :user, :error

    def self.allowed?(user)
      !(user.super_admin? || STAFF_ROLES.include?(user.role))
    end

    def initialize(user)
      @user = user
    end

    # Deletes the account when the typed email matches and the user may delete it. Returns false
    # and sets `error` otherwise.
    def call(typed_email)
      @error = if !self.class.allowed?(user)
                 'Staff accounts cannot be deleted here. Ask another admin to remove it.'
               elsif !typed_email.to_s.strip.casecmp?(user.email)
                 'The email does not match your account.'
               end
      return false if error

      User.transaction do
        keep_download_counts
        user.destroy!
      end
      true
    end

    private

    # Counters skip validations on purpose: one UPDATE per file, as DownloadableFile#count_download.
    def keep_download_counts
      user.user_downloads.group(:downloadable_file_id).sum(:download_count).each do |file_id, count|
        next unless count.positive?

        # rubocop:disable-next Rails/SkipsModelValidations
        DownloadableFile.update_counters(file_id, download_count: -count, anonymous_download_count: count)
      end
    end
  end
end
