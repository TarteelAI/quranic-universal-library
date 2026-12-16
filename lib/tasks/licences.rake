namespace :licences do
  desc <<~DESC
    Import licences and per-resource licence info from a JSON file.

      bin/rails licences:import                      # dry run, prints what would change
      bin/rails licences:import APPLY=1              # write the changes
      bin/rails licences:import FILE=path/to.json    # another file
      bin/rails licences:import APPLY=1 OVERWRITE=1  # also replace notices/attribution already set by hand

    Licences are matched by name. Resources are matched by resource_content_id;
    a resource whose name no longer matches the file is skipped and reported.
  DESC
  task import: :environment do
    file = ENV['FILE'].presence || Rails.root.join('db/licences/resource_licences.json')
    apply = ENV['APPLY'].present?
    overwrite = ENV['OVERWRITE'].present?
    data = JSON.parse(File.read(file))

    # The list fields are HTML now: a JSON array becomes a <ul>, a string is kept as HTML.
    list = lambda do |value|
      next value.presence if value.is_a?(String)

      items = Array(value).map(&:to_s).map(&:strip).compact_blank
      "<ul>#{items.map { |item| "<li>#{ERB::Util.html_escape(item)}</li>" }.join}</ul>" if items.any?
    end
    normalize = ->(name) { name.to_s.downcase.gsub(/[^a-z0-9]/, '') }

    licence_ids = {}
    stats = Hash.new(0)
    skipped = []

    Licence.transaction do
      data.fetch('licences').each do |row|
        # The file's name is the title users see. A licence made here takes it as its CMS name too;
        # one already here is found by either, so renaming it in the CMS keeps the match.
        title = row.fetch('name')
        # A licence renamed in the file lists its old names, so the rename updates the same row.
        licence = [title, *row['previous_names']].lazy.map { |n| Licence.find_by(title: n) || Licence.find_by(name: n) }
                                                 .find(&:present?) || Licence.new(name: title)
        licence.assign_attributes(
          title:,
          short_name: row['short_name'],
          url: row['url'],
          summary: row['summary'],
          allowed_usage: list.call(row['allowed']),
          allowed_usage_with_permission: list.call(row['allowed_with_permission']),
          prohibited_usage: list.call(row['prohibited']),
          terms_and_conditions: [list.call(row['conditions']), row['terms'].presence].compact.join("\n").presence,
          attribution: row['attribution'],
          copyright_holders: list.call(row['copyright_holders']),
          contact: row['contact'],
          credits: row['credits'],
          special_thanks: row['special_thanks']
        )
        licence.name = row['cms_name'] if row['cms_name'].present?
        licence.publish_on_qul = row['publish_on_qul'] if row.key?('publish_on_qul')

        stats[licence.new_record? ? :licences_created : (licence.changed? ? :licences_updated : :licences_unchanged)] += 1
        licence.save!
        licence_ids[row.fetch('key')] = licence.id
      end

      data.fetch('resources').each do |row|
        id = row.fetch('resource_content_id')
        content = ResourceContent.find_by(id: id)

        if content.nil?
          skipped << "#{id} #{row['name']}: resource content not found"
          next
        end

        # IDs can drift between databases, so the name has to agree too.
        known_names = [content.name, *DownloadableResource.where(resource_content_id: id).pluck(:name)]
        if known_names.none? { |name| normalize.call(name) == normalize.call(row['name']) }
          skipped << "#{id} #{row['name']}: name here is #{content.name.inspect}"
          next
        end

        if row['licence'].present? && !licence_ids.key?(row['licence'])
          skipped << "#{id} #{row['name']}: unknown licence key #{row['licence']}"
          next
        end

        if row['licence'].present?
          link = ResourceLicence.find_or_initialize_by(resource_content_id: id)
          link.licence_id = licence_ids[row['licence']]

          # file field => resource_licences column
          { 'attribution' => :attribution, 'source_info' => :source_url, 'custom_terms' => :notes,
            'credits' => :credits, 'special_thanks' => :special_thanks }.each do |field, column|
            next unless row.key?(field)
            next if link[column].present? && !overwrite

            link[column] = row[field].presence
          end

          stats[link.new_record? ? :resource_licences_created : (link.changed? ? :resource_licences_updated : :resource_licences_unchanged)] += 1
          link.save!
        end

        # The copyright notice still lives on the permission row (the download restriction reads it).
        if row['copyright_notice'].present?
          permission = ResourcePermission.find_or_initialize_by(resource_content_id: id)
          permission.copyright_notice = row['copyright_notice'] if permission.copyright_notice.blank? || overwrite
          permission.save! if permission.changed?
        end
      end

      raise ActiveRecord::Rollback unless apply
    end

    stats.sort.each { |key, count| puts "#{key}: #{count}" }

    if skipped.any?
      puts "\nSkipped #{skipped.size}:"
      skipped.each { |line| puts "  #{line}" }
    end

    covered = data['resources'].map { |row| row['resource_content_id'] }
    missing = DownloadableResource.where(published: true).where.not(resource_content_id: covered).order(:resource_type, :name)
    if missing.any?
      puts "\nPublished resources not in the file (#{missing.size}):"
      missing.each { |resource| puts "  #{resource.resource_content_id} #{resource.resource_type} #{resource.name}" }
    end

    puts "\nDry run, nothing saved. Run again with APPLY=1 to write." unless apply
  end
end
