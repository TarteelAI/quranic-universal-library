# frozen_string_literal: true

module Draft
  # What the Approve popup of the draft translations and draft tafsirs pages shows for one
  # resource: what the pending drafts change, the changelog it suggests and which follow-up steps
  # apply (Draft::ApprovalRun runs them).
  class ApprovalChecklist
    TARTEEL_TAG = 'Tarteel'
    # In the changelog text, becomes "212 ayahs", or the ayahs themselves when there are few
    AYAHS_TOKEN = '{ayahs}'

    attr_reader :resource

    def self.supports?(resource)
      resource.tafsir? || (resource.translation? && resource.one_ayah?)
    end

    # stats: what the approve job returned
    def self.changelog_text(template, stats)
      count = stats[:updated].to_i + stats[:created].to_i
      keys = Array(stats[:verse_keys])
      ayahs = "#{count} #{'ayah'.pluralize(count)}"
      ayahs += ": #{keys.to_sentence}" if count.positive? && keys.size == count

      template.to_s.gsub(AYAHS_TOKEN, ayahs).strip
    end

    def initialize(resource)
      @resource = resource
    end

    def kind
      resource.tafsir? ? 'tafsir' : 'translation'
    end

    # [[label, count], …] of what the pending drafts would change
    def counts
      resource.tafsir? ? tafsir_counts : translation_counts
    end

    def default_title
      "#{resource.name}: updated to the latest #{[source, 'version'].compact.join(' ')}"
    end

    def default_text
      "Imported the new version of this #{kind}#{" from #{source}" if source}. " \
        "This update changed #{AYAHS_TOKEN}."
    end

    def downloadable
      resource.primary_downloadable_resource
    end

    # How many users the update email would go to
    def downloaders_count
      return 0 unless downloadable

      UserDownload.where(downloadable_file_id: downloadable.downloadable_files.select(:id)).distinct.count(:user_id)
    end

    def tarteel?
      resource.tags.exists?(name: TARTEEL_TAG)
    end

    # The formats to choose from; a tafsir has one
    def tarteel_formats
      resource.tafsir? ? {} : TarteelExport::FORMATS
    end

    private

    def source
      if resource.sourced_from_quranenc? then 'QuranEnc'
      elsif resource.sourced_from_tafsir_app? then 'tafsir.app'
      end
    end

    def translation_counts
      validation = Draft::TranslationValidation.new(resource)
      [['Changed ayahs', validation.changed.size], ['New ayahs', validation.new_text.size],
       ['Same as the live text', validation.same.size],]
    end

    def tafsir_counts
      drafts = Draft::Tafsir.where(resource_content_id: resource.id)
      [['Drafts that differ from the live text', drafts.where(text_matched: false).count],
       ['Drafts same as the live text', drafts.where(text_matched: true).count],]
    end
  end
end
