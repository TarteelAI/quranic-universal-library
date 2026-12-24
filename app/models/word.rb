# == Schema Information
#
# Table name: words
#
#  id                         :integer          not null, primary key
#  audio_url                  :string
#  char_type_name             :string
#  class_name                 :string
#  code_dec                   :integer
#  code_dec_v3                :integer
#  code_hex                   :string
#  code_hex_v3                :string
#  code_v1                    :string
#  code_v2                    :string
#  en_transliteration         :string
#  image_blob                 :text
#  image_url                  :string
#  line_number                :integer
#  line_v2                    :integer
#  location                   :string
#  meta_data                  :jsonb
#  page_number                :integer
#  pause_name                 :string
#  position                   :integer
#  sequence_number            :integer
#  text_digital_khatt         :string
#  text_digital_khatt_indopak :string
#  text_digital_khatt_v1      :string
#  text_imlaei                :string
#  text_imlaei_simple         :string
#  text_indopak               :string
#  text_indopak_nastaleeq     :string
#  text_qpc_hafs              :string
#  text_qpc_hafs_tajweed      :string
#  text_qpc_nastaleeq         :string
#  text_qpc_nastaleeq_hafs    :string
#  text_uthmani               :string
#  text_uthmani_simple        :string
#  text_uthmani_tajweed       :string
#  hafs_reads                 :boolean          default(TRUE), not null
#  number                     :integer
#  number_last                :integer
#  sub_position               :integer          default(0), not null
#  v2_page                    :integer
#  verse_key                  :string
#  word_index                 :integer
#  created_at                 :datetime         not null
#  updated_at                 :datetime         not null
#  chapter_id                 :integer
#  char_type_id               :integer
#  lemma_id                   :integer
#  root_id                    :integer
#  stem_id                    :integer
#  token_id                   :integer
#  topic_id                   :integer
#  verse_id                   :integer
#
# Indexes
#
#  index_words_on_chapter_id       (chapter_id)
#  index_words_on_char_type_id     (char_type_id)
#  index_words_on_lemma_id         (lemma_id)
#  index_words_on_location         (location)
#  index_words_on_position         (position)
#  index_words_on_root_id          (root_id)
#  index_words_on_sequence_number  (sequence_number) UNIQUE
#  index_words_on_stem_id          (stem_id)
#  index_words_on_token_id         (token_id)
#  index_words_on_topic_id         (topic_id)
#  index_words_on_verse_id         (verse_id)
#  index_words_on_verse_key        (verse_key)
#  index_words_on_word_index       (word_index)
#  index_words_on_number           (number) UNIQUE WHERE number IS NOT NULL
#

class Word < QulQuranRecord
  include StripWhitespaces

  MUSHAF_TO_TEXT_ATTR_MAPPING = {
    1 => 'code_v2',
    2 => 'code_v1',
    3 => 'text_indopak',
    4 => 'text_uthmani',
    5 => 'text_qpc_hafs',
    6 => 'text_indopak_nastaleeq',
    7 => 'text_indopak_nastaleeq',
    8 => 'text_indopak_nastaleeq',
    13 => 'text_qpc_hafs',
    14 => 'text_qpc_nastaleeq_hafs',
    15 => 'text_indopak_nastaleeq',
    16 => 'text_indopak_nastaleeq',
    21 => 'text_qpc_hafs_tajweed'
  }

  has_paper_trail on: %i[update destroy], ignore: %i[created_at updated_at]

  belongs_to :verse
  belongs_to :char_type
  belongs_to :topic, optional: true
  belongs_to :token, optional: true
  belongs_to :root, optional: true
  belongs_to :lemma, optional: true
  belongs_to :stem, optional: true

  has_many :word_translations
  has_many :word_transliterations
  has_many :word_synonyms
  has_many :synonyms, through: :word_synonyms
  has_many :mushaf_words
  has_many :derived_words, class_name: 'Morphology::DerivedWord'
  has_many :morphology_word_segments, class_name: 'Morphology::WordSegment'
  has_one :tajweed_word

  # for eager loading
  has_one :mushaf_word
  has_one :word_translation
 
  # has_one :pause_mark
  has_one :morphology_word, class_name: 'Morphology::Word'

  has_one :ur_translation, -> { where language_id: 174 }, class_name: 'WordTranslation'
  has_one :bn_translation, -> { where language_id: 20 }, class_name: 'WordTranslation'
  has_one :id_translation, -> { where language_id: 67 }, class_name: 'WordTranslation'
  has_one :en_translation, -> { where language_id: 38 }, class_name: 'WordTranslation'
  has_one :zh_translation, -> { where language_id: 185 }, class_name: 'WordTranslation'
  has_one :uz_translation, -> { where language_id: 175 }, class_name: 'WordTranslation'
  has_one :fa_translation, -> { where language_id: 43 }, class_name: 'WordTranslation' # Farsi
  has_one :fr_translation, -> { where language_id: 49 }, class_name: 'WordTranslation' # French
  has_one :tr_translation, -> { where language_id: 167 }, class_name: 'WordTranslation' # Turkish

  has_one :ur_transliteration, -> { where language_name: 'urdu' }, class_name: 'WordTransliteration'

  has_one :arabic_transliteration
  after_update :update_mushaf_word_text

  scope :words, -> { where char_type_id: 1 }
  # Words Hafs reads. The shared-word skeleton (number) also holds the rare
  # word another riwayah reads and Hafs does not; Hafs-only paths scope here.
  scope :hafs, -> { where hafs_reads: true }
  scope :with_sajdah_marker, -> { where "meta_data ? 'sajdah'" }
  scope :with_optional_sajdah, -> { where("meta_data ->> 'sajdah-type' = 'optional'") }

  scope :with_sajdah_position_overline, -> { where("meta_data ->> 'sajdah-position' LIKE ?", '%overline%') }
  scope :with_sajdah_position_ayah_marker, -> { where("meta_data ->> 'sajdah-position' LIKE ?", '%ayah-marker%') }
  scope :with_sajdah_position_word_ends, -> { where("meta_data ->> 'sajdah-position' LIKE ?", '%word-end%') }

  scope :with_hizb_marker, -> { where "meta_data ? 'hizb'" }
  scope :starts_with_eq, lambda { |letters| QuranWordFinder.new(self).find_by_starting_letter(letters) }
  scope :ends_with_eq, lambda { |letters| QuranWordFinder.new(self).find_by_ending_letter(letters) }
  scope :letters_cont, lambda { |letters| QuranWordFinder.new(self).find_by_letters(letters) }

  # sub_position orders a word another riwayah reads after its Hafs neighbour
  default_scope { order(position: :asc, sub_position: :asc) }
  alias_attribute :code_v4, :code_v2

  def grammar_segmented_text
    morphology_word_segments.map do |seg|
      "<span class='#{seg.get_segment_color}'>#{seg.text_uthmani}</span>"
    end.join
  end

  def self.ransackable_scopes(*)
    %i[letters_cont starts_with_eq ends_with_eq]
  end

  # Suggested fixes to the root, stem and lemma of the words of an ayah.
  # params: { word_id => { root: 'ر ح م', stem: 'رَّحْمَٰنِ', lemma: 'رَحْمَٰن' } }, blank removes the link.
  # Text that isn't a root, stem or lemma yet is a missing one, it's added when the draft is approved.
  # Returns the errors, one draft is saved for each word that changed.
  def self.save_root_suggestions(verse, params, user, comment: nil)
    words = verse.words.words.index_by { |word| word.id.to_s }
    errors = []
    drafts = []

    params.each do |word_id, links|
      word = words[word_id.to_s]
      next unless word

      changes = {}
      missing = {}
      { 'root' => Root, 'stem' => Stem, 'lemma' => Lemma }.each do |link, model|
        text = links[link].to_s.strip
        record = model.find_by_text(text) if text.present?
        changes[link] = record&.id
        next unless text.present? && record.nil?

        if Draft::WordRoot.valid_new_text?(link, text)
          missing["new_#{link}"] = text
        else
          errors << "#{word.location}: #{text} isn't a valid #{link}"
        end
      end
      draft = Draft::WordRoot.for_word(word, user, comment, changes)
      draft.meta_data = missing

      drafts << draft unless draft.matches_current?
    end

    errors << 'Nothing was changed' if errors.empty? && drafts.empty?
    drafts.each { |draft| draft.save(validate: false) } if errors.empty?

    errors
  end

  def self.without_root
    Word.words.joins("LEFT JOIN roots ON words.root_id = roots.id")
        .where("words.root_id IS NULL OR roots.id IS NULL")
  end

  def self.without_stem
    Word.words.joins("LEFT JOIN stems ON words.stem_id = stems.id")
        .where("words.stem_id IS NULL OR stems.id IS NULL")
  end

  def self.without_lemma
    Word.words.joins("LEFT JOIN lemmas ON words.lemma_id = lemmas.id")
        .where("words.lemma_id IS NULL OR lemmas.id IS NULL")
  end

  def first_word?
    position == 1
  end

  def last_word?
    position == verse.words_count
  end

  def next_word
    Word.where(word_index: word_index + 1).first
  end

  def previous_word
    Word.where(word_index: word_index - 1).first
  end

  def to_s
    location
  end

  def translation_for_language(lang)
    word_translations.where(language_id: lang.id).first
  end

  def char_type_id=(val)
    super(val)
    self.char_type_name = CharType.find(val).name
  end

  def humanize
    "#{location} - #{text_uthmani}"
  end

  # The form of this word in a script: a column for column-backed scripts
  # (every Hafs script), a word_texts row for row-backed ones (the riwayah
  # imports). nil means the riwayah does not read this word.
  def text_for(script)
    return nil if script.nil?

    case script.storage
    when 'column' then public_send(script.column_name)
    when 'rows' then WordText.find_by(script_id: script.id, word_id: id)&.text
    when 'legacy' # keyed by the riwayah's own word key; exact only for Kufi-numbered riwayat until phase 4 maps the rest
      script.word_resource_content_id && QuranScript::ByWord.find_by(resource_content_id: script.word_resource_content_id, key: location)&.text
    end
  end

  def text_for_mushaf(mushaf_id)
    mushaf = Mushaf.find_by(id: mushaf_id)
    if mushaf&.script
      text_for(mushaf.script)
    elsif (attr = MUSHAF_TO_TEXT_ATTR_MAPPING[mushaf_id.to_i]) # legacy: mushafs without a script
      send attr
    else
      text = MushafWord.where(word: self, mushaf_id: mushaf_id).first&.text
      text || text_indopak_nastaleeq
    end
  end

  def qa_tajweed_image_url(word_location=nil, format: 'png')
    s, a, w = (word_location || location).split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.png"
    else
      "#{WORDS_CDN}/qa-color/#{s}/#{a}/#{w}.#{format}"
    end
  end

  def rq_tajweed_image_url(format: 'png')
    s, a, w = location.split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.png"
    else
      "#{WORDS_CDN}/rq-color/#{s}/#{a}/#{w}.#{format}"
    end
  end

  def qa_black_image_url(format: 'png')
    s, a, w = location.split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.png"
    else
      "#{WORDS_CDN}/qa-black/#{s}/#{a}/#{w}.#{format}"
    end
  end

  def tajweed_svg_url
    s, a, w = location.split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.svg"
    else
      "#{WORDS_CDN}/svg-tajweed/#{s}/#{a}/#{w}.svg"
    end
  end

  def corpus_image_url
    s, a, w = location.split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.png"
    else
      "#{WORDS_CDN}/corpus/#{s}/#{a}/#{w}.png"
    end
  end

  def tajweed_v4_image_url(format: 'png')
    s, a, w = location.split(':')

    if ayah_mark?
      "#{WORDS_CDN}/common/#{a}.png"
    else
      "#{WORDS_CDN}/v4-tajweed/#{s}/#{a}/#{w}.#{format}"
    end
  end

  def word?
    'word' == char_type_name
  end

  def sajdah?
    text_uthmani.include?('۩') || meta_data&.dig('sajdah')
  end

  def sajdah_number
    if sajdah?
      meta_data&.dig('sajdah') || verse.sajdah_number
    end
  end

  def ayah_mark?
    'end' == char_type_name
  end

  def hizb?
    text_uthmani.include? '۞'
  end

  def meta_data=(val)
    json = Oj.safe_load(val)

    json.keys.each do |key|
      formatted_key = format_meta_key(key)

      if formatted_key != key
        json[formatted_key] = json[key]
        json.delete(key)
      end
    end

    super json
  end

  protected

  # A script column changed: refresh the cached text of every mushaf whose
  # script reads that column, and the joined ayah text on the verse. The
  # mushaf set comes from mushafs.script_id (P3.4); LEGACY_COLUMN_MUSHAFS is
  # the hard-coded fan-out that ran before, kept for mushafs with no script.
  LEGACY_COLUMN_MUSHAFS = {
    'text_qpc_nastaleeq_hafs' => [14, 15],
    'text_qpc_nastaleeq' => [23],
    'text_indopak_nastaleeq' => [6, 7, 8, 17],
    'text_qpc_hafs' => [5, 27, 13],
    'text_uthmani' => [4],
    'text_indopak' => [3],
    'code_v1' => [2],
    'code_v2' => [1, 19],
    'text_uthmani_tajweed' => [16],
    'text_qpc_hafs_tajweed' => [21],
    'text_digital_khatt' => [20],
    'text_digital_khatt_v1' => [22],
    'text_digital_khatt_indopak' => [24],
    'text_indonesian_sign_language' => [31],
    'text_indopak_misbah' => [32]
  }.freeze

  def update_mushaf_word_text
    changed = LEGACY_COLUMN_MUSHAFS.keys.select { |c| saved_change_to_attribute?(c) }
    changed.each do |column|
      mushaf_ids = self.class.mushaf_ids_for_column(column)
      update_text_for_mushaf(mushaf_ids, public_send(column)) if mushaf_ids.any?
      update_ayah_script(column)
    end
  end

  # Mushafs whose cached text is copied from this column: those pointing at a
  # script on the column, plus the legacy list for mushafs that have no script yet.
  def self.mushaf_ids_for_column(column)
    with_script = Mushaf.where(script_id: Script.column_backed.where(column_name: column).select(:id)).pluck(:id)
    legacy = Mushaf.where(id: LEGACY_COLUMN_MUSHAFS.fetch(column, []), script_id: nil).pluck(:id)
    (with_script + legacy).uniq
  end

  def update_text_for_mushaf(mushaf_id, text)
    MushafWord.where(word_id: id, mushaf_id: mushaf_id).update_all text: text
  end

  def update_ayah_script(script_type)
    script_text = verse.words.order('position ASC').reload.pluck(script_type).join(' ')
    verse.update(script_type => script_text)
  end
end
