require 'net/http'

namespace :audio do
  # The asset manifest publishes each Tarteel reciter's total mp3 size and
  # duration, and audio_files.json publishes them per surah. Both are read from
  # the size and duration stored on each surah file, which go stale when an mp3
  # is replaced on the CDN and nobody probes it again.
  #
  # This compares every surah of the reciters in the manifest with the mp3 on
  # the CDN, and probes again only the files that are wrong:
  #   - no size or no duration stored
  #   - the CDN's size (or etag) differs from what we stored
  #   - the stored duration is more than 2 seconds shorter than the end of the
  #     surah's last ayah segment
  #
  # Progress is saved on each reciter's ResourceContent after every surah, so
  # the task can be run again after a crash or restart and only picks up the
  # surahs it has not finished. A surah whose check or probe failed is not
  # marked done, so the next run tries it again.
  #
  #   bin/rake audio:fix_tarteel_audio_meta                 # check and fix
  #   DRY_RUN=1 bin/rake audio:fix_tarteel_audio_meta       # check only, saves nothing
  #   IDS=1574,1469 bin/rake audio:fix_tarteel_audio_meta   # some reciters (resource content ids)
  #   RESET=1 bin/rake audio:fix_tarteel_audio_meta         # forget progress, check everything again
  #
  # Export the gapless reciters again afterwards, so audio_files.json and the
  # manifest pick up the fixes.
  desc 'Check and fix the stored size and duration of the Tarteel gapless reciters'
  task fix_tarteel_audio_meta: :environment do
    dry_run = ENV['DRY_RUN'].present?
    reset = ENV['RESET'].present?
    threads = (ENV['THREADS'] || 8).to_i
    duration_tolerance_ms = 2_000

    # Meta keys on the reciter's ResourceContent.
    done_key = 'audio-meta-check-done'               # surah numbers already checked or fixed
    issues_key = 'audio-meta-check-issues'           # { surah => what still needs a look }
    completed_key = 'audio-meta-check-completed-at'  # set once all 114 surahs are done

    head = lambda do |url, redirects_left = 2|
      uri = URI.parse("#{url}?#{Time.now.to_i}") # skip a stale CDN edge copy
      attempts = 0

      begin
        attempts += 1
        response = Net::HTTP.start(uri.host, uri.port, use_ssl: uri.scheme == 'https', open_timeout: 10, read_timeout: 10) do |http|
          http.request(Net::HTTP::Head.new(uri))
        end

        if response.is_a?(Net::HTTPRedirection) && response['location'].present? && redirects_left.positive?
          next head.call(URI.join(url, response['location']).to_s.sub(/\?\d+\z/, ''), redirects_left - 1)
        end

        next({ error: "HTTP #{response.code}" }) unless response.is_a?(Net::HTTPSuccess)

        { size: response['content-length'].to_i, etag: response['etag'].presence&.delete('"') }
      rescue StandardError => e
        retry if attempts < 3
        { error: e.message }
      end
    end

    head_all = lambda do |files|
      queue = Queue.new
      files.each { |file| queue << file }
      results = Concurrent::Map.new

      Array.new(threads) do
        Thread.new do
          while (file = (queue.pop(true) rescue nil))
            results[file.id] = head.call(file.audio_url)
          end
        end
      end.each(&:join)

      results
    end

    totals = lambda do |recitation|
      scope = recitation.chapter_audio_files.where(chapter_id: 1..114)
      [scope.sum(:file_size).to_i, scope.sum(:duration_ms).to_i]
    end

    tag = Tag.where(name: 'Tarteel').first
    resource_ids = ResourceContent
                     .recitations
                     .one_chapter
                     .joins(:resource_tags)
                     .where(resource_tags: { tag_id: tag.id })
                     .pluck(:id)
    resource_ids &= ENV['IDS'].split(',').map(&:to_i) if ENV['IDS'].present?

    recitations = Audio::Recitation.where(resource_content_id: resource_ids).order(:id).to_a
    puts "#{dry_run ? 'Checking (dry run)' : 'Checking and fixing'} #{recitations.size} reciters"
    needs_a_look = []

    recitations.each do |recitation|
      resource = recitation.get_resource_content
      resource.meta_data ||= {}
      label = "#{resource.meta_value('exported-tag') || recitation.name} (recitation #{recitation.id}, resource #{resource.id})"

      if reset && !dry_run
        [done_key, issues_key, completed_key].each { |key| resource.delete_meta_value(key) }
        resource.save(validate: false)
      end

      done = reset ? [] : Array(resource.meta_value(done_key)).map(&:to_i)
      issues = reset ? {} : (resource.meta_value(issues_key) || {}).dup

      save_progress = lambda do
        next if dry_run

        resource.set_meta_value(done_key, done.uniq.sort)
        resource.set_meta_value(issues_key, issues)
        resource.set_meta_value(completed_key, Time.current.iso8601) if (1..114).all? { |surah| done.include?(surah) }
        resource.save(validate: false)
      end

      files = recitation.chapter_audio_files.where(chapter_id: 1..114).order(:chapter_id).to_a
      missing = (1..114).to_a - files.map(&:chapter_id)
      pending = files.reject { |file| done.include?(file.chapter_id) }

      puts "\n#{label}: #{files.size}/114 surahs, #{files.size - pending.size} already done, #{pending.size} to check"
      puts "  missing surahs: #{missing.join(', ')}" if missing.any?
      next if pending.empty?

      segment_ends = Audio::Segment
                       .where(audio_recitation_id: recitation.id)
                       .group(:chapter_id)
                       .maximum(:timestamp_to)
      before_size, before_duration = totals.call(recitation)
      remote = head_all.call(pending)
      changed = false

      pending.each do |file|
        surah = file.chapter_id
        cdn = remote[file.id]
        last_ayah_end = segment_ends[surah].to_i

        if cdn[:error]
          puts "  surah #{surah}: CDN check failed (#{cdn[:error]}), will retry next run"
          next
        end

        reasons = []
        reasons << "size #{file.file_size.to_i} != CDN #{cdn[:size]}" if file.file_size.to_i != cdn[:size]
        reasons << 'etag changed' if cdn[:etag] && file.content_etag.present? && cdn[:etag] != file.content_etag
        reasons << 'no duration' if file.duration_ms.to_i.zero?
        if last_ayah_end - file.duration_ms.to_i > duration_tolerance_ms
          reasons << "duration #{file.duration_ms.to_i}ms < last ayah end #{last_ayah_end}ms"
        end

        if reasons.empty?
          done << surah
          issues.delete(surah.to_s)
          save_progress.call
          next
        end

        puts "  surah #{surah}: #{reasons.join('; ')}"
        next if dry_run

        old_size = file.file_size.to_i
        old_version = file.published_version

        # One transaction, so a crash can't save the new size without the
        # version bump (the rerun would then see a matching size and skip it).
        probed = Audio::ChapterAudioFile.transaction do
          # Probes the mp3 with ffprobe and saves size, duration and version.
          next false unless Audio::AudioFileMetaData.new(recitation: recitation).send(:update_audio_file_meta_data, file)

          file.reload
          # A file probed for the first time keeps its version, but a different
          # size means the mp3 really was replaced, so apps holding the old one
          # must download it again.
          if old_size.positive? && file.file_size.to_i != old_size && file.published_version == old_version
            file.bump_content_version!
          end
          true
        end

        unless probed
          puts '    -> probe failed, will retry next run'
          next
        end

        changed = true
        puts "    -> now #{file.file_size.to_i} bytes, #{file.duration_ms}ms, v#{file.published_version}"

        issue = if file.file_size.to_i != cdn[:size]
                  "size still #{file.file_size.to_i}, CDN #{cdn[:size]}"
                elsif last_ayah_end - file.duration_ms.to_i > duration_tolerance_ms
                  # The mp3 is what it is; the segments run past its end.
                  "audio is #{file.duration_ms}ms but segments end at #{last_ayah_end}ms"
                end

        if issue
          issues[surah.to_s] = issue
        else
          issues.delete(surah.to_s)
        end

        done << surah
        save_progress.call
      end

      if changed
        recitation.update_audio_stats
        after_size, after_duration = totals.call(recitation)
        puts "  total size #{before_size} -> #{after_size} bytes, duration #{before_duration} -> #{after_duration}ms"
      end

      issues.each { |surah, issue| needs_a_look << "#{label} surah #{surah}: #{issue}" }
    end

    puts "\nDone#{dry_run ? ' (dry run, nothing saved)' : ''}"
    if needs_a_look.any?
      puts "#{needs_a_look.size} need a look by hand:"
      needs_a_look.each { |line| puts "  #{line}" }
    end
  end
end