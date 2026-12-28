# frozen_string_literal: true

module Content
  # The site's /llms.txt (https://llmstxt.org): what QUL is, how an app should use it (download the
  # files and ship them, not call a live API), and links to the agent skill, the catalog JSON, the
  # starter kits, and every docs page and resource guide as raw Markdown. Built from config/docs.yml,
  # config/kits.yml and Catalog::Taxonomy, so it follows them without an edit here.
  module LlmsTxt
    # The docs categories for contributors to QUL itself, listed under Optional.
    CONTRIBUTOR_CATEGORIES = ['contribute-code', 'contribute-data'].freeze

    def self.render
      base = origin
      api = "#{base}/api/catalog"
      <<~MARKDOWN
        # Quranic Universal Library (QUL)

        > QUL is Tarteel's open library of Quranic data: Quran scripts, translations, tafsirs, recitations with word timing, mushaf layouts, fonts, morphology, topics and metadata, published as downloadable files (JSON, SQLite, CSV and more).

        QUL is download-first: download files once, verify their MD5, and ship or self-host them. `/api/v1` is not a public API: do not call it from an app. Downloads may require a QUL account (`qul auth login` at #{base}/cli/authorize, `--manual` for headless, or `QUL_TOKEN`).

        ## Agent skill

        - [QUL agent skill](#{base}/skill/SKILL.md): official instructions for coding agents, from inspecting a repo to `qul.lock` and updates.

        ## Catalog JSON

        Public, cached, CORS `*`. Relative paths resolve against #{base}.

        - [Catalog index](#{api}/index.json): every published resource, type, languages, formats, status, requires, licence and restricted flag.
        - [Resource detail](#{api}/resources/{type}/{slug}.json): files, MD5s, schemas, sample code, licence, related resources, guide and changelog.
        - [Download manifest](#{api}/manifest.json): every published file and recent changelog keyed by slug (cached 5m), for `qul.lock`.
        - [Starter kits](#{api}/kits.json): curated resource sets by app type.
        - [Guided setup](#{api}/setup.json): setup questions mapped to formats and resource types.

        ## QUL CLI

        Install `npm install -g @tarteel-ai/qul` or run `npx @tarteel-ai/qul` (Node 24, zero deps). Run `qul --help` for `auth`, `search`, `add`, `install`, `check` and `update`.

        ## Resource types

        #{Catalog::Taxonomy::TYPES.each_value.map { |t| "- `#{t.key}` (#{t.title}): #{t.summary}" }.join("\n")}

        ## Starter kits

        #{Kits.all.map { |k| "- `#{k.key}` (#{k.title}): #{k.blurb} Add it with `qul add --kit #{k.key}`." }.join("\n")}

        #{docs_sections(base)}
      MARKDOWN
    end

    # Canonical origin from default_url_options (APP_HOST on staging, qul.tarteel.ai in prod), never
    # request.base_url, so a forged X-Forwarded-Host cannot poison the 24h edge cache.
    def self.origin
      options = Rails.application.routes.default_url_options
      host = options[:host].presence
      return SeoHelper::HOST unless host

      protocol = options[:protocol].presence || 'https'
      port = options[:port].presence
      "#{protocol}://#{host}#{":#{port}" if port}"
    end

    def self.docs_sections(base)
      main, optional = DocsManifest.categories.partition { |category| CONTRIBUTOR_CATEGORIES.exclude?(category.slug) }
      guides = Catalog::Taxonomy::GUIDES.map do |type, key|
        "- [#{Catalog::Taxonomy.type(type).title} guide](#{base}/docs/#{key}.md)"
      end
      [
        *main.map { |category| docs_section("Docs: #{category.title}", [category], base) },
        "## Docs: Resource guides\n\n#{guides.join("\n")}\n",
        docs_section('Optional', optional, base),
      ].join("\n").chomp
    end

    def self.docs_section(heading, categories, base)
      lines = categories.flat_map do |category|
        titled(category.pages).map do |page, title|
          "- [#{title}](#{base}/docs/#{page.slug}.md)#{": #{category.description}" if page.slug == category.slug}"
        end
      end
      "## #{heading}\n\n#{lines.join("\n")}\n"
    end

    # Each page with its title, a child's after its parent's ("Tutorials: Recitation").
    def self.titled(pages, parent = nil)
      pages.flat_map do |page|
        title = [parent, page.title].compact.join(': ')
        [[page, title], *titled(page.children, title)]
      end
    end

    private_class_method :docs_sections, :docs_section, :titled
  end
end
