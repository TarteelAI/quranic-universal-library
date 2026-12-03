=begin
i=Importer::IslamEnc.new
i.import_draft 'ur'
i.import_draft 'ar'
=end

module Importer
  class IslamEnc < Base
    DEBUG = true

    MAPPING = {
      ur: 906,
      tr: 907,
      fa: 909, # persian_saadi
      id: 910,
      ru: 911,
      ar: 912,
      zh: 1685,
      sw: 1686,
    }

    # classes: source css class => our class
    # unwrap: drop these spans but keep their text
    # text_replacements: fixes for the text
    BLOCK_PARSERS = {
      zh: {
        classes: { c2: 'green', c3: 'brown', c4: 'brown', c5: 'brown', c6: 'blue' },
        # c1 is the highlight for quoted speech. In Chinese it often starts
        # at one quote and ends at another one far away
        unwrap: '.c1',
        join_lines_with: ''
      },
      sw: {
        classes: { c1: 'brown', c2: 'green', c3: 'brown', c4: 'brown', c5: 'brown', c6: 'blue' }
      },
      ur: {
        classes: { c2: 'green', c3: 'brown', c4: 'arabic qpc-hafs brown', c5: 'brown', c6: 'blue' },
        # Source has a symbol font for Urdu, a single latin letter after a
        # name is shown as the honorific
        text_replacements: {
          /(?<![A-Za-z])e(?![A-Za-z])/ => 'ﷺ',
          /(?<![A-Za-z])u(?![A-Za-z])/ => ' علیہ السلام ',
          /(?<![A-Za-z])i(?![A-Za-z])/ => ' علیہما السلام ',
          /(?<![A-Za-z])o(?![A-Za-z])/ => ' علیہم السلام ',
          /(?<![A-Za-z])t(?![A-Za-z])/ => ' رضی اللہ عنہ ',
          /(?<![A-Za-z])r(?![A-Za-z])/ => ' رضی اللہ عنہا ',
          /(?<![A-Za-z])w(?![A-Za-z])/ => ' رضی اللہ عنہما ',
          /(?<![A-Za-z])y(?![A-Za-z])/ => ' رضی اللہ عنہم ',
          /(?<![A-Za-z])g(?![A-Za-z])/ => ' رضی اللہ عنہن ',
          /(?<![A-Za-z])a(?![A-Za-z])/ => ' رحمہ اللہ ',
          /(?<![A-Za-z])S(?![A-Za-z])/ => ' رحمہم اللہ '
        }
      },
      fa: {
        classes: { c2: 'green', c3: 'brown', c4: 'arabic qpc-hafs brown', c5: 'brown', c6: 'blue' }
      },
      ar: {
        classes: { c3: 'brown', c4: 'arabic qpc-hafs brown', c5: 'brown', c6: 'blue' }
      },
      id: {
        classes: { c2: 'green', c3: 'brown', c4: 'brown', c5: 'brown', c6: 'blue' }
      },
      ru: {
        classes: { c1: 'brown', c2: 'green', c3: 'brown', c4: 'brown', c5: 'brown', c6: 'blue' }
      },
      tr: {
        classes: { c1: 'brown', c2: 'green', c3: 'brown', c4: 'brown', c5: 'brown', c6: 'blue' }
      }
    }

    def import_albainin_saadi
      require 'csv'
      resource = ResourceContent.find(915)
      url = "https://gist.githubusercontent.com/naveed-ahmad/e1d0a6d1f7e2b99d3468319fe30e1f90/raw/64cc9ca2d6b225f12c5ce69f49b6f524363ee97f/quran-translation-sq-saadi-2023-11-12%252013%252035%252057.csv"
      content = URI.parse(url).read
      csv_data = CSV.parse(content)

      csv_data.each do |row|
        verse = Verse.find_by(verse_key: "#{row[0]}:#{row[1]}")
        text = sanitize_text(row[2], {})
        record = create_draft_tafsir(text, verse, resource, [verse])

        puts record.id
      end

      resource.run_draft_import_hooks

      updated = {}
      Draft::Tafsir.where(resource_content_id: resource.id).order('verse_id ASC').each do |t|
        next if updated[t.verse_id]

        if t.draft_text.strip.downcase == '<i>Shko ne ajetin tjeter per vazhdimin e tefsirit</i>'.downcase
          updated[t.verse_id] = true

          first_ayah = Verse.find_by(verse_key: t.group_verse_key_from)
          last_ayah = Verse.find_by(verse_key: t.group_verse_key_to)

          next_group_ayah_key = last_ayah.next_ayah.verse_key
          last_ayah = Verse.find_by(verse_key: next_group_ayah_key)

          first_ayah.id.upto(last_ayah.id) do |n|
            updated[n] = true
          end

          Draft::Tafsir
            .where(resource_content_id: resource.id)
            .where(verse_id: (first_ayah.id..last_ayah.id))
            .update_all(
              group_verse_key_from: first_ayah.verse_key,
              group_verse_key_to: last_ayah.verse_key,
              group_verses_count: (last_ayah.id - first_ayah.id) + 1,
              start_verse_id: first_ayah.id,
              end_verse_id: last_ayah.id,
              group_tafsir_id: first_ayah.id
            )

          text = Draft::Tafsir
                   .where(resource_content_id: resource.id, verse_id: last_ayah.id).first.draft_text

          Draft::Tafsir
            .where(resource_content_id: resource.id, verse_id: first_ayah.id).update(draft_text: text)
        end
      end
    end

    def import(lang, chapter_number = nil)
      language = Language.find_by(iso_code: lang)

      resource = if MAPPING[lang.to_sym]
                   ResourceContent.find(MAPPING[lang.to_sym])
                 else
                   ResourceContent.tafsirs.where(
                     language_id: language.id,
                     name: 'Tafsir As-Saadi'
                   ).first_or_initialize
                 end

      if resource.new_record?
        resource.slug = "#{lang}-tafsir-as-saadi"
        resource.approved = false
      end

      resource.cardinality_type = ResourceContent::CardinalityType::NVerse
      resource.resource_type = 'content'
      resource.language_name = language.name.downcase
      resource.save(validate: false)

      new_tafsir_ids = []

      if chapter_number
        chapter = Chapter.find(chapter_number)
        groups = parse_tafsir("data/islam_enc/#{lang}/#{chapter_number}.html", lang)
        new_tafsir_ids += import_groups(resource, groups, chapter, lang)
      else
        files = Dir["data/islam_enc/#{lang}/*.html"].sort_by do |file|
          file[/\d+/].to_i
        end

        files.each do |file|
          chapter = Chapter.find file[/\d+/].to_i
          groups = parse_tafsir(file, lang)
          new_tafsir_ids += import_groups(resource, groups, chapter, lang)
        end

        # Drafts left from an older run have different ayah groups and would
        # overlap with the new ones. Fixes suggested by users are kept.
        Draft::Tafsir
          .where(resource_content_id: resource.id, user_id: nil)
          .where.not(id: new_tafsir_ids)
          .delete_all
      end

      resource.run_draft_import_hooks
    end

    def download_all
      ['ar', 'ru', 'ur', 'id', 'fa', 'tr', 'zh', 'sw'].each do |language|
        download(language)
      end
    end

    def download(language)
      FileUtils.mkdir_p("data/islam_enc/#{language}")

      1.upto(114) do |chapter_id|
        url = "https://saadi.islamenc.com/#{language}/browse/sura/#{chapter_id}"

        puts "downloading #{language} #{chapter_id}"
        result = get_html(url)
        File.open("data/islam_enc/#{language}/#{chapter_id}.html", "wb") do |file|
          file.puts result.body
        end
      end
    end

    def detect_classes
      mapping = {
        ur: {},
        ru: {},
        ar: {},
        fa: {},
        id: {},
        tr: {}
      }

      mapping.keys.each do |key|
        Dir["data/islam_enc/#{key}/*.html"].each do |f|
          begin
            docs = Nokogiri::HTML::DocumentFragment.parse(File.read(f))

            klasses = docs.search(".container .col span").map do |e|
              e.attribute('class')&.value
            end

            klasses.each do |c|
              mapping[key][c] ||= 0
              mapping[key][c] += 1
            end
          end
        end
      end

      output = {
        "ur" => {
          "c4 hafs" => 22928,
          "c2" => 22154,
          "c3" => 116,
          "c6" => 14334,
          "c5" => 5435, # group count
          "c4" => 16674
        },
        "ru" => {
          "c3" => 3732,
          "c2" => 20051,
          "c4 hafs" => 22954,
          "c6" => 15253,
          "c5" => 647,
          "c1" => 254
        },
        "ar" => {
          "c4 hafs" => 23034,
          "c2" => 6276,
          "c3" => 153,
          "c6" => 11995,
          "c5" => 692
        },
        "fa" => {
          "c4 hafs" => 22948,
          "c2" => 11497,
          "c3" => 2333,
          "c6" => 18046,
          "c4" => 15247,
          "c5" => 2444
        },
        "id" => {
          "c2" => 28720,
          "c4 hafs" => 22936,
          "c6" => 14308,
          "c3" => 117,
          "c4" => 11729,
          "c5" => 1123
        },
        "tr" => {
          "c2" => 13297,
          "c4 hafs" => 22819,
          "c3" => 117,
          "c6" => 18025,
          "c1" => 18660,
          "c5" => 737,
          "c4" => 3
        }
      }
    end

    def export_draft(lang)
      resource = ResourceContent.find(MAPPING[lang.to_sym])

      json = {}

      Draft::Tafsir.where(resource_content_id: resource.id).each do |t|
        json[t.verse_key] = {
          draft_text: t.draft_text,
          group_verse_key_from: t.group_verse_key_from,
          group_verse_key_to: t.group_verse_key_to,
          group_verses_count: t.group_verses_count,
          group_tafsir_id: t.group_tafsir_id,
          start_verse_id: t.start_verse_id,
          end_verse_id: t.end_verse_id,
          tafsir_id: t.tafsir_id,
          meta_data: t.meta_data
        }
      end

      File.open("data/islam_enc/saadi-exported/saadi-#{lang}.json", 'wb') do |file|
        file << JSON.generate(json, { state: JsonNoEscapeHtmlState.new })
      end
    end

    def import_draft(lang)
      resource = ResourceContent.find(MAPPING[lang.to_sym])
      data = get_json("https://quran-assets.tarteel.ai/qul-data/saadi-exported/saadi-#{lang}.json")
      #data = JSON.parse(File.read("saadi-#{lang}.json"))

      data.keys.each do |key|
        verse = Verse.find_by(verse_key: key)
        draft = Draft::Tafsir.where(
          resource_content_id: resource.id,
          verse_id: verse.id
        ).first_or_initialize

        draft.attributes = data[key]

        existing_tafsir = Tafsir
                            .where(resource_content_id: resource.id)
                            .where(":ayah >= start_verse_id AND :ayah <= end_verse_id ", ayah: verse.id)
                            .first

        draft.tafsir_id = existing_tafsir&.id
        draft.current_text = existing_tafsir&.text
        draft.text_matched = existing_tafsir&.text == draft.draft_text
        draft.verse_key = verse.verse_key
        draft.need_review = !draft.text_matched || (existing_tafsir && (existing_tafsir.start_verse_id != draft.start_verse_id || existing_tafsir.end_verse_id != draft.end_verse_id))
        draft.imported = false
        draft.save
        puts draft.id
      end

      puts "DONE, running after import hooks"
      resource.run_draft_import_hooks
    end

    protected

    def parse_tafsir(file, lang)
      if BLOCK_PARSERS[lang.to_sym]
        process_tafsir_blocks(file, lang)
      else
        send("process_#{lang}_tafsir", file)
      end
    end

    def process_ru_tafsir(file)
      css_class_mapping = {
        c2: 'green',
        c3: 'brown',
        c4: 'brown',
        c6: 'blue',
        c5: 'brown',
        c1: 'brown'
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first
      group_reg = /^\(\d+[-\s]*(\d+)\)/

      tafsir_groups = {}
      container.search(".alert.alert-warning").each do |group_dom|
        ayah_group_parent = group_dom.parent
        group = parse_ayah_group(group_dom)

        group_dom.remove
        ayah_group_parent.search('.hafs').each do |a|
          a.parent.remove
        end
        group_translation = ayah_group_parent.children.to_s.strip
        ayah_group_parent.remove

        if group_translation.present?
          group_translation = fix_ayah_text sanitize_text("<p class=translation>#{group_translation}</p>", css_class_mapping)
        end

        tafsir_groups[group] = {
          texts: [group_translation]
        }
      end

      container.search("._ar,.btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = div.search(".c2").first&.text.to_s

        unless ayah_range.match(/^\(\d+[-\s]?(\d+)?\)/)
          ayah_range = nil
        end

        text = div.to_s.strip
        next if ['Makkiyah', 'Madaniyah'].include?('text')

        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.present?
          group = ayah_range.scan(/\d+/).map(&:to_i)
        else
          group = last_ayah_group || [1]
        end

        group = last_ayah_group if group.blank?
        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      # File.open("debugg.html", "wb") do |f|
      #   f.puts docs.to_s
      # end

      tafsir_groups
    rescue Exception => e
      Sentry.capture_exception(e)
    end

    def process_id_tafsir(file)
      css_class_mapping = {
        c2: 'green',
        c3: 'brown',
        c4: 'brown',
        c6: 'blue',
        c5: 'brown'
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first
      group_reg = /^\(\d+[-\s]*(\d+)\)/

      tafsir_groups = {}
      container.search(".alert.alert-warning").each do |group_dom|
        ayah_group_parent = group_dom.parent
        group = parse_ayah_group(group_dom)

        group_dom.remove
        ayah_group_parent.search('.hafs').each do |a|
          a.parent.remove
        end
        group_translation = ayah_group_parent.children.to_s.strip
        ayah_group_parent.remove

        if group_translation.present?
          group_translation = fix_ayah_text sanitize_text("<p class=translation>#{group_translation}</p>", css_class_mapping)
        end

        tafsir_groups[group] = {
          texts: [group_translation]
        }
      end

      container.search("._ar,.btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = div.search(".c2").first&.text.to_s

        unless ayah_range.match(/^\(\d+[-\s]?(\d+)?\)/)
          ayah_range = nil
        end

        text = div.to_s.strip
        next if ['Makkiyah', 'Madaniyah'].include?('text')

        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.present?
          group = ayah_range.scan(/\d+/).map(&:to_i)
        else
          group = last_ayah_group || [1]
        end

        group = last_ayah_group if group.blank?
        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      # File.open("debugg.html", "wb") do |f|
      #   f.puts docs.to_s
      # end

      tafsir_groups
    rescue Exception => e
      Sentry.capture_exception(e)
    end

    def process_ar_tafsir(file)
      css_class_mapping = {
        c3: 'brown',
        c6: 'blue',
        c5: 'brown',
        c4: 'arabic qpc-hafs brown',
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first

      tafsir_groups = {}
      container.search(".alert.alert-warning").each do |group_dom|
        group_dom.search(".aya-anchor").remove
        group = group_dom.text.strip.scan(/\d+/).map(&:to_i)
        tafsir_groups[group] = { texts: [] }
      end

      container.search(".alert.alert-warning").each do |group_dom|
        group_dom.parent.remove # remove Arabic and Urdu translation
      end

      container.search(".btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = div.search(".c4.hafs:first-child").text.to_s.strip

        text = div.to_s
        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.blank?
          group = last_ayah_group || [1]
        else
          group = ayah_range.scan(/\d+/).map(&:to_i)
        end

        group = last_ayah_group if group.blank?
        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      File.open("debug.html", "wb") do |f|
        f.puts docs.to_s
      end

      tafsir_groups
    rescue Exception => e
      puts e.message
    end

    def process_fa_tafsir(file)
      css_class_mapping = {
        c2: 'green',
        c3: 'brown',
        c4: 'arabic qpc-hafs brown',
        c6: 'blue',
        c5: 'brown'
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first

      tafsir_groups = {}
      container.search(".alert.alert-warning").each do |group_dom|
        ayah_group_parent = group_dom.parent
        group = parse_ayah_group(group_dom)

        group_dom.remove
        ayah_group_parent.search('.hafs').each do |a|
          a.parent.remove
        end
        group_translation = ayah_group_parent.children.to_s.strip
        ayah_group_parent.remove

        if group_translation.present?
          group_translation = fix_ayah_text sanitize_text("<p class=translation>#{group_translation}</p>", css_class_mapping)
        end

        tafsir_groups[group] = {
          texts: [group_translation]
        }
      end

      container.search("._ar,.btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = div.search(".c2").text.strip
        text = div.to_s
        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.present?
          group = ayah_range.scan(/\d+/).map(&:to_i)
        else
          group = last_ayah_group || [1]
        end

        group = last_ayah_group if group.blank?
        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      # File.open("debugg.html", "wb") do |f|
      #   f.puts docs.to_s
      # end

      tafsir_groups
    rescue Exception => e
    end

    def process_tr_tafsir(file)
      css_class_mapping = {
        c2: 'green',
        c3: 'brown',
        c6: 'blue',
        c1: 'brown',
        c5: 'brown',
        c4: 'brown'
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first

      tafsir_groups = {}

      container.search(".alert.alert-warning").each do |group_dom|
        ayah_group_parent = group_dom.parent
        group = parse_ayah_group(group_dom)

        group_dom.remove
        ayah_group_parent.search('.hafs').each do |a|
          a.parent.remove
        end

        group_translation = ayah_group_parent.children.to_s.strip
        ayah_group_parent.remove

        if group_translation.present?
          group_translation = fix_ayah_text sanitize_text("<p class=translation>#{group_translation}</p>", css_class_mapping)
        end

        tafsir_groups[group] = {
          texts: [group_translation]
        }
      end

      container.search("._ar,.btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = nil

        div.children.each do |c|
          begin
            if c.text? && c.text.strip.blank?
              c.remove
            else
              if ayah_range.blank?
                match = c.text.to_s.strip.match(/^\d+[-]?\d*./)

                if match
                  ayah_range = match.to_s.scan(/\d+/).map(&:to_i)
                end
              end
            end
          end
        end

        text = div.to_s
        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.blank?
          group = last_ayah_group || [1]
        else
          group = ayah_range
        end

        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      File.open("debugg.html", "wb") do |f|
        f.puts docs.to_s
      end

      tafsir_groups
    rescue Exception => e
      puts e.message
      puts e.backtrace
    end

    def process_ur_tafsir(file)
      css_class_mapping = {
        #"c4 hafs" => 22928,
        c4: 'arabic qpc-hafs brown',
        c2: 'green',
        c3: 'brown',
        c6: 'blue',
        c5: 'brown' # group count
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first

      tafsir_groups = {}

      container.search(".alert.alert-warning").each do |group_dom|
        ayah_group_parent = group_dom.parent
        group = parse_ayah_group(group_dom)
        group_dom.remove

        ayah_group_parent.search('.hafs').each do |a|
          a.parent.remove
        end

        group_translation = ayah_group_parent.children.to_s.strip
        ayah_group_parent.remove

        if group_translation.present?
          group_translation.gsub! 'e', 'ﷺ'
          group_translation.gsub! 'o', "علیہ السلام"
          group_translation = fix_ayah_text sanitize_text("<p class=translation>#{group_translation}</p>", css_class_mapping)
        end

        tafsir_groups[group] = {
          texts: [group_translation]
        }
      end

      container.search("._ar,.btn-light").remove # remove Arabic saddi
      container.search(".aya-anchor").remove

      if info = container.search(".alert.alert-info")[0]
        info.parent.remove
      end

      last_ayah_group = nil

      container.search("div").each do |div|
        ayah_range = div.search(".c5").text.strip
        text = div.to_s
        text.gsub! 'e', 'ﷺ'
        text.gsub! 'o', " علیہ السلام "
        parsed_text = sanitize_text(text, css_class_mapping)
        parsed_text = fix_ayah_text(parsed_text)

        if ayah_range.present?
          group = ayah_range.scan(/\d+/).map(&:to_i)
        else
          group = last_ayah_group || [1]
        end

        ayah_group = find_group(tafsir_groups, group.first)

        if ayah_range.blank?
          # some ayah ranges has the info, like reason for revelation etc.
          # make it part of the text
          tafsir_groups[ayah_group][:texts].push parsed_text
        else
          tafsir_groups[ayah_group][:texts].push parsed_text
        end

        last_ayah_group = ayah_group
      end

      File.open("debugg.html", "wb") do |f|
         f.puts docs.to_s
       end

      tafsir_groups
    end

    # The page is a flat list of blocks. A block with the yellow ayah range
    # header starts a group, every block after it belongs to that group.
    # Layout is the same for all languages, only the css classes and few
    # text fixes differ, see BLOCK_PARSERS.
    def process_tafsir_blocks(file, lang)
      config = BLOCK_PARSERS.fetch(lang.to_sym)
      css_class_mapping = config[:classes]

      docs = Nokogiri::HTML::DocumentFragment.parse(File.read(file))
      container = docs.search(".container .col").first
      first_verse_id = Verse.where(chapter_id: File.basename(file).to_i, verse_number: 1).pick(:id)
      # Ayahs of the group, Quran quotes of a tafsir are mostly from its ayahs
      verse_ids = lambda do |group|
        (first_verse_id + group.first - 1)..(first_verse_id + group.last - 1)
      end

      if config[:unwrap].present?
        container.search(config[:unwrap]).each { |span| span.replace(span.children) }
      end

      tafsir_groups = {}
      current_group = nil
      # Text before the first group, like "this surah is Makki"
      intro = []

      start_group = lambda do |group|
        texts = intro
        intro = []

        # Source repeats an ayah in two headers, like 18:99 and 18:99-101.
        # Ayah can have only one tafsir, merge them.
        tafsir_groups.keys.each do |existing|
          next if existing.last < group.first || existing.first > group.last

          texts = tafsir_groups.delete(existing)[:texts] + texts
          group = [[existing.first, group.first].min, [existing.last, group.last].max]
        end

        group = group.uniq
        tafsir_groups[group] = { texts: texts }
        current_group = group
      end

      container.element_children.each do |block|
        # Surah title with the next/prev surah buttons
        next if block.at('.alert.text-center')

        if (group_dom = block.at('.alert.alert-warning'))
          start_group.call parse_ayah_group(group_dom)
          group_dom.remove
          # Arabic ayah text. It has a wrapper in translated pages, Arabic
          # page has it directly in the block
          block.search('.hafs').each do |ayah|
            ayah.parent == block ? ayah.remove : ayah.parent.remove
          end

          translation = block_html(block, config)
          # Arabic has no translation, only a "." is left after the ayah text
          if translation.match?(/\p{L}/)
            tafsir_groups[current_group][:texts].push block_text("<p class=translation>#{translation}</p>", css_class_mapping, lang, verse_ids.call(current_group))
          end
        else
          # Each tafsir block links to its ayahs with <a id="aya-29">.
          # Few ayahs have no header (2:29, 4:77 in Chinese), without this
          # their text would go into the previous ayah's group.
          ayahs = block.search('a.aya-anchor[id]').map { |a| a['id'][/\d+/].to_i }
          if ayahs.present? && (current_group.nil? || ayahs.min > current_group.last)
            start_group.call [ayahs.min, ayahs.max]
          end

          # Arabic saadi shown above the translated one, and the link to ayah
          block.search('._ar, .aya-anchor').remove
          text = block_html(block, config)
          next if text.blank?

          text = block_text("<div>#{text}</div>", css_class_mapping, lang, current_group && verse_ids.call(current_group))

          if current_group
            tafsir_groups[current_group][:texts].push text
          else
            intro.push text
          end
        end
      end

      tafsir_groups
    end

    def block_text(html, css_class_mapping, lang, verse_ids)
      fix_ayah_text sanitize_text(html, css_class_mapping, lang, verse_ids)
    end

    # Source wraps long text with line breaks. One after the end of a
    # sentence is a new paragraph, others are in the middle of a sentence.
    def block_html(block, config)
      if config[:text_replacements]
        block.xpath('.//text()').each do |node|
          text = node.content
          config[:text_replacements].each { |from, to| text = text.gsub(from, to) }
          node.content = text
        end
      end

      # Chinese has no space between words
      joiner = config[:join_lines_with] || ' '

      block
        .inner_html
        .strip
        .gsub(/(?<=[。！？；：”）｝}.!?؟۔:;؛»’)\]﴾﴿"])\s*\n\s*/, '<br>')
        .gsub(/\s*\n\s*/, joiner)
    end

    def import_groups(resource, groups, chapter, lang)
      ids = []

      groups.keys.each do |group|
        verses = chapter.verses.where(verse_number: group).order('verse_number asc')

        text = groups[group][:texts].join('')
        tafsir = create_draft_tafsir(text, verses.first, resource, verses)
        tafsir.update_columns(
          need_review: draft_changed?(tafsir),
          imported: false,
          reviewed: false
        )

        puts "#{resource.name} #{verses.first.verse_key} - #{tafsir.id}"
        ids.push(tafsir.id)
      end

      ids
    end

    # Html of a draft is never the same as the live tafsir (whitespaces, lang
    # classes), need_review is for the drafts with different text or ayahs.
    def draft_changed?(draft)
      existing = draft.tafsir
      return true if existing.nil?
      return true if existing.start_verse_id != draft.start_verse_id || existing.end_verse_id != draft.end_verse_id

      plain_text(existing.text) != plain_text(draft.draft_text)
    end

    def plain_text(html)
      sanitize(html.to_s).gsub(/[[:space:]]+/, '')
    end

    def find_group(tafsir_groups, ayah)
      ayah = ayah.to_i

      ayah_group = tafsir_groups.keys.detect do |group|
        if group.length == 1
          group.include?(ayah.to_i)
        else
          first, last = group
          ayah >= first && ayah <= last
        end
      end

      ayah_group
    end

    def sanitize_text(text, class_mapping, language = nil, verse_ids = nil)
      TAFSIR_SANITIZER.sanitize(
        text,
        class_mapping: class_mapping,
        split_text: false,
        resource_language: language,
        verse_ids: verse_ids
      ).html
    end

    def fix_ayah_text(text)
      char_mapping = {
        "ہ": "ه",
        "ی": "ي",
        "ک": "ك",
        "ھ": "ه",
        "ْ": "ۡ",
        "٘": "",
      }

      docs = Nokogiri::HTML::DocumentFragment.parse(text)
      # Sanitizer turns a Quran quote into <quran-text>
      docs.search(".qpc-hafs, quran-text").each do |dom|
        content = dom.content
        char_mapping.each do |k, v|
          content = content.gsub k.to_s, v.to_s
        end

        dom.content = content
      end

      docs.to_s
    end

    def parse_ayah_group(group_dom)
      group = group_dom.text.strip.scan(/\d+/).map(&:to_i)
      group = group - [0] # Some ayah group has weird 0 value []0-29] for Urdu for example
      group
    end
  end
end