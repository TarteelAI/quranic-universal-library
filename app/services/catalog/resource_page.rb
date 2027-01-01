# frozen_string_literal: true

module Catalog
  # What the detail page of one published resource shows: its files with their download facts,
  # why a restricted resource cannot be downloaded, the resources it works with, the data facts,
  # the licence, the changelog and the issue link. It knows nothing of the request or the session:
  # the caller passes the signed-in user, who may be allowed to download a restricted resource.
  #
  # The CMS rows (files, links, permission, changelog) and the content rows (resource content,
  # language, mushaf) are in separate databases and are loaded in separate queries.
  class ResourcePage
    Download = Data.define(:id, :name, :filename, :format, :format_label, :byte_size, :md5) # rubocop:disable Naming/VariableNumber -- md5 is the prop name
    Fact = Data.define(:label, :value)
    Link = Data.define(:resource)
    Group = Data.define(:key, :label, :links)
    VIEW_ONLY = 'The publisher allows this resource to be viewed here but not downloaded.'

    Licence = Data.define(:name, :url, :summary)
    # The Licence tab: the licence's terms (usage lists, terms and conditions, copyright holders:
    # sanitized HTML), what the resource's own link adds to them (a note, credits, special thanks,
    # its source) and how to reach the copyright holder.
    LicenceTerms = Data.define(:name, :title, :short_name, :summary, :url, :allowed, :ask_first, :prohibited,
                               :terms, :notes, :credits, :special_thanks, :copyright_holders, :contact,
                               :confidence,)
    # A label with a link where there is one (an email address, a web page).
    Reference = Data.define(:label, :href)
    # How to credit the resource: the credit line of the resource's link or its licence, and the
    # line QUL adds, which links to the resource's Licence tab.
    Attribution = Data.define(:line, :qul)
    Change = Data.define(:id, :title, :excerpt, :date)

    # Data (the default: an overview of the format, then the preview), Docs (the whole format doc),
    # Licence and Changelog.
    TABS = ['data', 'docs', 'licence', 'changelog'].freeze

    # Relation groups of "Works with", in this order. A link is listed from the resource that
    # holds it (`from`) or, for links that read the same both ways, from either end. The links
    # and their types come from Catalog::Derived.
    GROUPS = [
      { key: 'requires', label: 'Requires', relation: 'requires', from: :self },
      { key: 'required_by', label: 'Needed by', relation: 'requires', from: :other },
      { key: 'pairs_with', label: 'Pairs with', relation: 'pairs_with', from: :either },
    ].freeze

    ISSUE_FORM = "#{SiteNav::REPO_URL}/issues/new".freeze

    # Editor HTML (resource info, copyright notices) is reduced to these before it becomes a prop.
    HTML_TAGS = [
      'p', 'br', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'li', 'a', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'code',
    ].freeze
    HTML_ATTRIBUTES = ['href'].freeze

    DATE_FORMAT = '%-d %B %Y'

    attr_reader :resource, :type

    def self.sanitize(html)
      return if html.blank?

      Rails::HTML5::SafeListSanitizer.new.sanitize(html, tags: HTML_TAGS, attributes: HTML_ATTRIBUTES).strip.presence
    end

    # `viewer` is the signed-in user or nil.
    def initialize(resource, viewer:)
      @resource = resource
      @type = Taxonomy.type(resource.resource_type)
      @viewer = viewer
    end

    # Restricted resources are downloaded by admins only (Catalog::DownloadsController too).
    def self.download_allowed?(resource, user)
      !resource.restrict_download? || user&.is_admin? || user&.is_super_admin? || false
    end

    def self.find(param)
      DownloadableResource.published
        .preload(:language, :downloadable_resource_tags, resource_content: [:language, { resource_licence: :licence }])
        .find_by_slug_or_id!(param)
    end

    # A published file with its blob attached, as the download panel and the bundle tray list it.
    def self.download(file)
      blob = file.file.blob
      format = Taxonomy.format_for(file.file_type)
      Download.new(id: file.id, name: file.file_type.to_s.strip, filename: blob.filename.to_s, format:,
                   format_label: Taxonomy.label(Taxonomy.formats, format), byte_size: blob.byte_size,
                   md5: md5(blob).to_s,) # rubocop:disable Naming/VariableNumber
    end

    # The hex MD5 of a blob, or nil for a blob made without a checksum.
    def self.md5(blob) # rubocop:disable Naming/VariableNumber -- the digest's name
      Base64.decode64(blob.checksum).unpack1('H*') if blob.checksum.present?
    end

    # A URL an editor typed, if it is a web URL: the page links it, so javascript: and the like stay out.
    def self.web_url(url)
      url = url.to_s.strip
      url if url.match?(%r{\Ahttps?://})
    end

    # The licence of a resource's content, or nil (the Licence tab and the bundle's zip README).
    def self.licence(resource)
      licence = published_licence(resource)&.licence
      Licence.new(name: licence.badge_name, url: web_url(licence.url), summary: licence.summary.presence) if licence
    end

    def self.published_licence(resource)
      link = resource.resource_content&.resource_licence
      link if link&.published?
    end

    def files
      @files ||= published_files.map { |file| self.class.download(file) }
    end

    def can_download?
      self.class.download_allowed?(resource, @viewer)
    end

    # Why a restricted resource cannot be downloaded, as sanitized HTML, for the download panel.
    # With a licence, a general sentence that points to the licence's terms of use (the old
    # permission row's notice is not shown); without one, that notice, or a general sentence.
    def restriction
      return unless resource.restrict_download?
      return "#{VIEW_ONLY} See the Licence tab for how you may use it." if licence

      self.class.sanitize(resource.resource_content&.resource_permission&.copyright_notice) ||
        "#{VIEW_ONLY} Ask them for permission to use it."
    end

    def summary
      resource.summary || type.summary
    end

    # The content row's export version (a unix time, which the asset manifest and the CDN file
    # names use as the version), or nil.
    def version
      exported = resource.resource_content&.meta_value('exported-version').to_s
      exported if exported.match?(/\A\d+\z/)
    end

    # The date of the export version where there is one, else of the newest file.
    def updated_on
      time = Time.zone.at(version.to_i) if version
      time ||= published_files.filter_map { |file| file.file.blob.created_at }.max
      time&.to_date
    end

    # The format doc of the Docs tab (Catalog::FormatDoc), or nil.
    def format_doc
      return @format_doc if defined?(@format_doc)

      @format_doc = FormatDoc.for(resource)
    end

    def works_with
      catalog = Derived.current
      outgoing = catalog.links_from(resource).select { |link| link.target.published }
      incoming = catalog.links_to(resource).select { |link| link.source.published }

      GROUPS.filter_map do |group|
        links = group_links(group, outgoing, incoming)
        Group.new(key: group[:key], label: group[:label], links:) if links.any?
      end
    end

    # The overview on the Data tab. The type is in the page header, and the updated date in the
    # download panel.
    def facts # rubocop:disable Metrics/AbcSize -- one list of facts, in display order
      [
        *(type.key == 'recitation' ? recitation_facts : granularity_fact),
        Fact.new(label: 'Language', value: language),
        Fact.new(label: 'Script family', value: Taxonomy.label(Taxonomy.script_families, resource.script_family)),
        Fact.new(label: 'Rendering', value: Taxonomy.label(Taxonomy.renderings, resource.rendering)),
        *layout_facts,
        Fact.new(label: 'Formats', value: files.map(&:format_label).uniq.join(', ')),
        Fact.new(label: 'Files', value: files.size.to_s),
        Fact.new(label: 'Tags', value: resource.tag_names.sort_by(&:downcase).join(', ')),
      ].select { |fact| fact.value.present? }
    end

    # The recitations that hold this recording's ayah by ayah clips.
    def clips
      Derived.current.clips_of(resource)
    end

    # The gapless recitation whose clips this resource holds, or nil.
    def gapless
      Derived.current.gapless_of(resource)
    end

    def guide_path
      Taxonomy.guide_path(resource.resource_type)
    end

    def licence
      return @licence if defined?(@licence)

      @licence = licence_terms
    end

    # A short credit line ("<resource> by <author>", else the resource's name) and the licence tab,
    # which holds the full terms and credits.
    def attribution
      line = resource_licence&.attribution_text.to_s.strip.presence || resource.catalog_name
      Attribution.new(line:, qul: "For the full licence, see #{resource.licence_tab_url}")
    end

    # Where the resource comes from, as its licence link names it. The content's data source is
    # not sent (the props carry none).
    def source
      url = resource_licence&.source_url.to_s.strip.presence
      Reference.new(label: url, href: self.class.web_url(url)) if url
    end

    def changelog
      return [] unless resource.resource_content_id

      @changelog ||= ChangeLog.published.where(resource_content_id: resource.resource_content_id).latest
        .map do |change|
        Change.new(id: change.id, title: change.title, excerpt: change.excerpt, date: change.created_at.to_date)
      end
    end

    # The tab to show: a known tab the page has, else Data (which also answers the old `preview`).
    def tab(key)
      tabs = TABS - (changelog.empty? ? ['changelog'] : []) - (format_doc ? [] : ['docs'])
      tabs.include?(key) ? key : 'data'
    end

    # The content issue form with the resource named, or the form chooser for a type the form's
    # dropdown lacks. `url` is the page's public URL.
    def issue_url(url)
      fields = { resource_name: resource.catalog_name, resource_link: url }
      option = Taxonomy::ISSUE_TYPES[resource.resource_type]
      return "#{ISSUE_FORM}/choose?#{fields.to_query}" unless option

      "#{ISSUE_FORM}?#{{ template: 'content_issue.yml', resource_type: option, **fields }.to_query}"
    end

    # The published files that have a blob, in order. Files the caller preloaded (with their
    # blobs) are read as they are, so a page per resource adds no query.
    def published_files
      @published_files ||= files_in_order.select { |file| file.file.attached? }
    end

    private

    def resource_licence
      self.class.published_licence(resource)
    end

    def licence_terms # rubocop:disable Metrics/AbcSize -- one prop per licence field
      link = resource_licence
      licence = link&.licence
      return unless licence

      sanitize = ->(html) { self.class.sanitize(html) }
      LicenceTerms.new(
        name: licence.badge_name, title: licence.title, short_name: licence.short_name.presence,
        summary: licence.summary.presence, url: self.class.web_url(licence.url),
        allowed: sanitize.call(licence.allowed_usage), ask_first: sanitize.call(licence.allowed_usage_with_permission),
        prohibited: sanitize.call(licence.prohibited_usage), terms: sanitize.call(licence.terms_and_conditions),
        notes: sanitize.call(link.notes), copyright_holders: sanitize.call(licence.copyright_holders),
        credits: [licence.credits, link.credits].filter_map(&sanitize),
        special_thanks: [licence.special_thanks, link.special_thanks].filter_map(&sanitize),
        contact: contact(licence.contact), confidence: link.confidence,
      )
    end

    # An email address, a web page or plain text.
    def contact(value)
      value = value.to_s.strip
      return if value.empty?

      href = if value.match?(URI::MailTo::EMAIL_REGEXP) then "mailto:#{value}"
             elsif value.match?(%r{\Ahttps?://}) then value
             end
      Reference.new(label: value, href:)
    end

    # Positions in SQL order: a file without one comes last.
    def files_in_order
      files = resource.downloadable_files
      return files.where(published: true).with_attached_file.order(:position, :id) unless files.loaded?

      files.select(&:published).sort_by { |file| [file.position || Float::INFINITY, file.id] }
    end

    def group_links(group, outgoing, incoming)
      mine = linked(outgoing, group[:relation], &:target)
      theirs = linked(incoming, group[:relation], &:source)
      { self: mine, other: theirs, either: mine + theirs }.fetch(group[:from]).uniq { |link| link.resource.id }
    end

    def linked(links, relation)
      links.select { |link| link.relation_type == relation }
        .map { |link| Link.new(resource: yield(link)) }
    end

    def granularity_fact
      [Fact.new(label: 'Granularity', value: resource.humanize_cardinality_type)]
    end

    def recitation_facts
      audio = if resource.cardinality_type == '1_chapter' then 'Gapless, one file for each surah'
              elsif gapless then 'One file for each ayah'
              else 'One file for each ayah, no gapless version'
              end
      coverage = letter_coverage if resource.catalog_timing == 'letter'
      [Fact.new(label: 'Timing data', value: Taxonomy.label(Taxonomy.timings, resource.catalog_timing)),
       Fact.new(label: 'Letter coverage', value: coverage&.to_s), Fact.new(label: 'Audio', value: audio),
       Fact.new(label: 'Riwayah', value: resource.catalog_riwayah),]
    end

    def letter_coverage
      id = ::Audio::Recitation.where(resource_content_id: resource.resource_content_id).pick(:id)
      ::Audio::LetterTimings.coverage(id) if id
    end

    def language
      (resource.language || resource.resource_content&.language)&.name
    end

    def layout_facts
      return [] unless resource.mushaf_layout?

      mushaf = MushafLayouts::Page.mushaf_for(resource)
      [Fact.new(label: 'Pages', value: mushaf&.pages_count&.to_s),
       Fact.new(label: 'Lines per page', value: mushaf&.lines_per_page&.to_s),]
    end
  end
end
