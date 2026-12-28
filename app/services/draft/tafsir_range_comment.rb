# frozen_string_literal: true

# The CMS comment a draft tafsir gets when its suggestion changes the ayah range of
# a tafsir. A range change touches two tafsirs: the one edited, and the group beside it
# that gains or loses the ayahs. The comment links both in the CMS, and for each ayah
# the group lets go of, the tafsir that has it or the group next to it.
#
#   Draft::TafsirRangeComment.new(draft, range_change, author: user).create
module Draft
  class TafsirRangeComment
    NAMESPACE = 'cms'
    # Above this many ayahs the comment names the range, not each ayah
    MAX_AYAHS = 30

    attr_reader :draft, :change, :author

    def initialize(draft, change, author:)
      @draft = draft
      @change = change
      @author = author
    end

    # Only a suggestion on an existing tafsir can change a range; a comment needs an author
    def needed?
      change.tafsir.present? && change.changed? && author.present? && draft.persisted?
    end

    def create
      return unless needed?

      ActiveAdmin::Comment.create(resource: draft, author: author, namespace: NAMESPACE, body: body)
    end

    def body
      [summary, released_line, added_line, *effect_lines].compact.join("\n")
    end

    private

    def summary
      "Ayah range of #{tafsir_link(change.tafsir, 'this tafsir')} changed from " \
        "#{change.range_label(change.old_range_ids)} to #{change.range_label(change.range_ids)}."
    end

    # Each ayah the group lets go of, with the tafsir to look at for it
    def released_line
      ids = change.released_ids
      return if ids.empty?
      return "Removed from this group: #{change.range_label(ids)} (#{ids.size} ayahs)." if ids.size > MAX_AYAHS

      "Removed from this group: #{ids.map { |id| released(id) }.join('; ')}."
    end

    def added_line
      ids = change.added_ids
      "Added to this group: #{change.range_label(ids)}." if ids.any?
    end

    # The groups that lose the added ayahs
    def effect_lines
      change.effects.map do |effect|
        was = tafsir_link(effect.tafsir)

        if effect.result == :archived
          "On approval the tafsir for #{was} is archived."
        else
          now = change.range_label([effect.new_start_id, effect.new_end_id].uniq)
          "On approval the tafsir for #{was} is shortened to #{now}."
        end
      end
    end

    def released(verse_id)
      key = change.verse_key(verse_id)
      covering = others.where('start_verse_id <= :id AND end_verse_id >= :id', id: verse_id).order(:id).first
      return "#{key}, which is also in the tafsir for #{tafsir_link(covering)}" if covering

      nearby = neighbour(verse_id)
      return "#{key}, which will have no tafsir" unless nearby

      "#{key}, which will have no tafsir; the group next to it is #{tafsir_link(nearby)}"
    end

    # The group an ayah let go of would join: the one before the new range, or the one after
    def neighbour(verse_id)
      if verse_id < change.start_verse_id
        others.where(end_verse_id: ...verse_id).order(end_verse_id: :desc).first
      else
        others.where('start_verse_id > ?', verse_id).order(:start_verse_id).first
      end
    end

    def others
      ::Tafsir.where(resource_content_id: draft.resource_content_id, archived: false).where.not(id: change.tafsir.id)
    end

    # A tafsir's page in the CMS, labelled with its ayah range
    def tafsir_link(tafsir, label = nil)
      label ||= [tafsir.group_verse_key_from, tafsir.group_verse_key_to].uniq.join(' - ')
      path = Rails.application.routes.url_helpers.cms_tafsir_path(tafsir)

      %(<a href="#{ERB::Util.html_escape(path)}">#{label}</a>)
    end
  end
end
