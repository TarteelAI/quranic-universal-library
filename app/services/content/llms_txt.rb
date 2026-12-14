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
      [header, types, kits, cli, docs].join("\n")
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

    def self.header
      base = origin
      api = "#{base}/api/catalog"
      <<~MARKDOWN
        # Quranic Universal Library (QUL)

        > QUL is Tarteel's open library of Quranic data: Quran scripts, translations, tafsirs, recitations with word timing, mushaf layouts, fonts, morphology, topics and metadata, published as downloadable files (JSON, SQLite, CSV and more).

        QUL is download-first. An app downloads the files it needs once, checks their MD5, and ships or self-hosts them; it does not call QUL at runtime. `/api/v1` is not a public API for app backends: do not call it from an app.

        1. Pick resources from the catalog JSON or a starter kit below.
        2. Download them with the `qul` CLI, which resolves what each resource requires, verifies every file and records it in `qul.lock`.
        3. Read each resource's schema (its catalog JSON) and its tutorial before writing code that reads the files.
        4. Later, `qul check` lists newer files and their changelogs, and `qul update` downloads them.

        Downloads may require a QUL account. A download that needs one answers 401 with JSON that says how to sign in (`qul auth login`, or a token in `QUL_TOKEN`).

        ## Agent skill

        - [QUL agent skill](#{base}/skill/SKILL.md): the official instructions for coding agents adding QUL data to a project, from inspecting the repository to `qul.lock` and updates.

        ## Catalog JSON

        Public, cached, readable from any origin. Paths in the answers (download_url, guide_url, page_url) are relative to #{base}.

        - [Catalog index](#{api}/index.json): every published resource with its type, languages, formats, status, superseded_by, requires, licence and restricted flag.
        - [Resource detail](#{api}/resources/{type}/{slug}.json): one resource's files (md5, byte_size, updated_at, download_url), table schemas, sample code, licence, related resources, guide and changelog.
        - [Download manifest](#{api}/manifest.json): every published file of every resource keyed by slug, with its MD5, licence and recent changelog (cached 5m), for comparing with `qul.lock` in one request.
        - [Starter kits](#{api}/kits.json): curated sets of resources for one kind of app.
        - [Guided setup](#{api}/setup.json): the questions (goal, platform, features, script, language) and how each answer maps to formats and resource types.
      MARKDOWN
    end

    def self.types
      lines = Catalog::Taxonomy::TYPES.each_value.map { |type| "- `#{type.key}` (#{type.title}): #{type.summary}" }
      "## Resource types\n\n#{lines.join("\n")}\n"
    end

    def self.kits
      lines = Kits.all.map do |kit|
        "- `#{kit.key}` (#{kit.title}): #{kit.blurb} Add it with `qul add --kit #{kit.key}`."
      end
      "## Starter kits\n\n#{lines.join("\n")}\n"
    end

    def self.cli
      <<~MARKDOWN
        ## qul CLI

        Install with `npm install -g @tarteelai/qul` or run directly with `npx @tarteelai/qul` (Node 24, no dependencies; source in `cli/` of https://github.com/TarteelAI/quranic-universal-library). `qul --help` lists every command.

        - `qul auth login` signs in through the browser, at `#{origin}/cli/authorize`; `qul auth login --manual` prints a code to paste instead, for headless machines.
        - `qul search`, `qul add`, `qul install`, `qul check` and `qul update` find, download, restore and update resources and keep `qul.lock`.
      MARKDOWN
    end

    def self.docs
      categories = DocsManifest.categories
      main, optional = categories.partition { |category| CONTRIBUTOR_CATEGORIES.exclude?(category.slug) }
      sections = main.map { |category| docs_section("Docs: #{category.title}", [category]) }
      sections << guides
      sections << docs_section('Optional', optional)
      sections.join("\n")
    end

    def self.docs_section(heading, categories)
      base = origin
      lines = categories.flat_map do |category|
        titled(category.pages).map do |page, title|
          "- [#{title}](#{base}/docs/#{page.slug}.md)#{": #{category.description}" if page.slug == category.slug}"
        end
      end
      "## #{heading}\n\n#{lines.join("\n")}\n"
    end

    # The resource guide of each type, the guide_url of its resources in the catalog JSON.
    def self.guides
      base = origin
      lines = Catalog::Taxonomy::GUIDES.map do |type, key|
        "- [#{Catalog::Taxonomy.type(type).title} guide](#{base}/docs/#{key}.md)"
      end
      "## Docs: Resource guides\n\n#{lines.join("\n")}\n"
    end

    # Each page with its title, a child's after its parent's ("Tutorials: Recitation").
    def self.titled(pages, parent = nil)
      pages.flat_map do |page|
        title = [parent, page.title].compact.join(': ')
        [[page, title], *titled(page.children, title)]
      end
    end

    private_class_method :header, :types, :kits, :cli, :docs, :docs_section, :guides, :titled
  end
end
