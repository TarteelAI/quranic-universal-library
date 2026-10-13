# frozen_string_literal: true

# quran-svg ayah polygons as the second witness for a generated layout (P5.6).
#
#   rake qiraat:svg:fetch                 the per-page JSON of the five traced
#                                         editions: the release zips pinned in
#                                         config/qiraat_sources.yml (quran-svg),
#                                         fetched by rake qiraat:fetch (from
#                                         QIRAT_DATA_PATH when it is set) and
#                                         unpacked into mushafs/<edition>/kfqc/json
#   rake qiraat:verify:svg_layout[warsh]  diff the generated mushaf against the
#                                         polygons: ayah order and lines per page;
#                                         review file tmp/qiraat/svg-diff-<key>.json;
#                                         with zero mismatches the mushaf is marked
#                                         layout_source = svg-verified
#   PAGES=1,2,50      check only these pages
require_relative '../../qiraat/layout/svg_diff'

namespace :qiraat do
  namespace :svg do
    SVG_DIR = Rails.root.join('tmp', 'qiraat', 'upstream', 'quran-svg')

    def svg_source
      YAML.safe_load(Rails.root.join('config', 'qiraat_sources.yml').read).dig('sources', 'quran-svg') or abort 'config/qiraat_sources.yml has no quran-svg entry'
    end

    desc 'Fetch the quran-svg per-page polygon JSON (the pinned release zips, unpacked)'
    task fetch: :environment do
      require 'zip'
      FileUtils.rm_rf(SVG_DIR) if SVG_DIR.join('.git').exist? # the sparse clone this task made before
      Rake::Task['qiraat:fetch'].invoke('quran-svg')
      svg_source['files'].each do |file|
        edition = file['path'].delete_suffix('-kfqc-json.zip')
        dir = SVG_DIR.join('mushafs', edition, 'kfqc', 'json')
        stamp = dir.join('.zip-sha256')
        next puts("  #{edition}: already unpacked") if stamp.exist? && stamp.read == file['sha256']

        FileUtils.rm_rf(dir)
        FileUtils.mkdir_p(dir)
        Zip::File.open(SVG_DIR.join(file['path']).to_s) do |zip|
          # the zips are flat: one <page>.json per entry, no folders
          zip.each do |e|
            dir.join(e.name).binwrite(e.get_input_stream.read) if e.file? && e.name.match?(/\A[\w-]+\.json\z/)
          end
        end
        stamp.write(file['sha256'])
        puts "  #{edition}: #{Dir[dir.join('*.json')].size} files"
      end
      puts "  quran-svg #{svg_source['release']} (#{svg_source['ref'][0, 12]})"
    end
  end

  namespace :verify do
    desc 'Diff a generated layout against the quran-svg polygons: rake qiraat:verify:svg_layout[warsh]'
    task :svg_layout, [:key] => :environment do |_, args|
      key = args[:key] or abort 'usage: rake qiraat:verify:svg_layout[warsh]'
      folder = Qiraat::Layout::SvgDiff::EDITIONS[key] or abort "quran-svg has no polygons for #{key} (Susi and Bazzi are reviewed by hand)"
      dir = Rails.root.join('tmp', 'qiraat', 'upstream', 'quran-svg', 'mushafs', folder, 'kfqc', 'json')
      abort "#{dir} missing: run rake qiraat:svg:fetch" unless dir.exist?
      slug, = Qiraat::Import::ScriptText::EDITIONS.fetch(key)
      script = Script.find_by(slug: slug) || (key == 'hafs' ? Script.find_by!(slug: 'qpc-hafs') : abort("script #{slug} missing"))
      mushaf = Mushaf.find_by(script_id: script.id, layout_source: Mushaf::GENERATED_LAYOUT_SOURCES) || (key == 'hafs' ? Mushaf.find(5) : abort("no generated mushaf for #{key}"))
      pages = ENV['PAGES'].presence&.split(',')&.map(&:to_i)
      t = Time.now
      r = Qiraat::Layout::SvgDiff.new(key: key, json_dir: dir, mushaf: mushaf, pages: pages).call
      out = Rails.root.join('tmp', 'qiraat', "svg-diff-#{key}.json")
      out.write(JSON.pretty_generate(r.merge(checked_at: Time.now.utc.iso8601, quran_svg_ref: svg_source['ref'], quran_svg_release: svg_source['release'])))
      r[:mismatches].first(25).each { |m| puts "    page #{m[:page]} #{m[:kind]} #{m[:ayah]}: svg #{m[:svg].inspect} generated #{m[:generated].inspect}" }
      puts "    ... #{r[:mismatches].size - 25} more" if r[:mismatches].size > 25
      puts "  review: #{out} (#{(Time.now - t).round(1)}s)"
      if r[:mismatches].empty? && pages.nil? && mushaf.layout_source == 'generated'
        mushaf.update_columns(layout_source: 'svg-verified')
        puts "  mushaf #{mushaf.id} (#{mushaf.name}) marked svg-verified"
      end
      exit(1) unless r[:mismatches].empty?
    end
  end
end
