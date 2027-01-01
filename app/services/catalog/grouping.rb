# frozen_string_literal: true

module Catalog
  # The rules that put the versions of one thing on one card: recitations by reciter, translations
  # and transliterations by language, tafsirs by work, Quran text by script and the record types by
  # kind. A group comes from a key the data holds (a reciter link, a language, a text type, a flag)
  # or from an editor's `group` override, never from a resource's name or the length of its audio. A
  # resource without a key has no group and keeps a card of its own, and so does an older version
  # (legacy or superseded), which its status badge explains. Like Catalog::Inference the rules know
  # nothing of the database; Catalog::Derived loads the facts.
  module Grouping
    # `key` is unique across the types; `title` is the card's.
    Group = Data.define(:key, :title)

    # `language` is [key, name]; `recitation` is Catalog::Recitations::Facts or nil; `text_type` is
    # the text a Quran script holds and `riwayah` whose; `mukhtasar` says a tafsir is a translation
    # of Al-Mukhtasar (the content row's `mukhtasar` key).
    Facts = Struct.new(:id, :type, :name, :cardinality, :older, :group, :version, :language, :recitation, :text_type,
                       :riwayah, :mukhtasar, keyword_init: true,)

    KINDS = Taxonomy::SECTIONS.fetch('data').types.freeze
    LANGUAGE_TYPES = ['translation', 'transliteration'].freeze
    MUKHTASAR = 'Al-Mukhtasar'
    WORD_BY_WORD = Taxonomy.label(Taxonomy.granularities, '1_word').freeze
    # The pill of a recording whose style an editor has not recorded.
    RECORDING = 'Recording'

    module_function

    def group(facts) # rubocop:disable Metrics/AbcSize, Metrics/CyclomaticComplexity -- one rule per type
      return if facts.older
      return Group.new(key: key(facts, TextKey.call(facts.group)), title: facts.group) if facts.group

      case facts.type
      when 'recitation'
        id, name = facts.recitation&.reciter
        Group.new(key: key(facts, "reciter-#{id}"), title: name) if id
      when *LANGUAGE_TYPES
        code, name = facts.language
        Group.new(key: key(facts, code), title: name) if code
      when 'tafsir' then Group.new(key: key(facts, TextKey.call(MUKHTASAR)), title: MUKHTASAR) if facts.mukhtasar
      when 'quran-script'
        Group.new(key: key(facts, facts.text_type), title: script_title(facts)) if facts.text_type
      when *KINDS then Group.new(key: facts.type, title: Taxonomy.type(facts.type).title)
      end
    end

    def key(facts, value)
      "#{facts.type}:#{value.tr(' ', '-')}"
    end

    def script_title(facts)
      Taxonomy::SCRIPT_TEXTS[facts.text_type] || facts.riwayah || facts.text_type.delete_prefix('text_').humanize
    end

    # Resource id => the label of its pill, for the members of one group in id order. An editor's
    # `version-label` is used as it is. Labels that repeat are numbered, and two packagings of one
    # recording share one.
    def labels(members) # rubocop:disable Metrics/AbcSize, Metrics/CyclomaticComplexity, Metrics/PerceivedComplexity -- a few passes over the members
      words = members.count { |facts| facts.cardinality == '1_word' }
      names = members.to_h { |facts| [facts.id, facts.version || label(facts, sole_word: words == 1)] }
      recordings = members.to_h { |facts| [facts.id, facts.recitation&.recording || facts.id] }
      same = members.group_by { |facts| names[facts.id] }
        .transform_values { |group| group.map { |facts| recordings[facts.id] }.uniq }

      members.to_h do |facts|
        name = names[facts.id]
        number = same[name].index(recordings[facts.id]) + 1
        [facts.id, same[name].one? ? name : "#{name} #{number}"]
      end
    end

    # What tells a version from the others of its group.
    def label(facts, sole_word: false)
      case facts.type
      when 'recitation' then recitation_label(facts.recitation)
      when 'tafsir', 'surah-info' then facts.language&.last || facts.name.squish
      when 'quran-script' then Taxonomy.label(Taxonomy.granularities, facts.cardinality) || facts.name.squish
      when *LANGUAGE_TYPES then facts.cardinality == '1_word' && sole_word ? WORD_BY_WORD : facts.name.squish
      else facts.name.squish
      end
    end

    def recitation_label(recitation)
      recitation&.style || recitation&.other_riwayah || RECORDING
    end
  end
end
