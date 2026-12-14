# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

RSpec.describe 'Agent discovery (/llms.txt, /skill/SKILL.md)', type: :request do
  include Devise::Test::IntegrationHelpers
  include DownloadFiles

  let(:skill) { Rails.root.join('config', 'agent', 'SKILL.md').read }

  # The QUL paths a document links or names, with its placeholders filled in. /api/v1 is named only
  # as the API not to call.
  def site_paths(text)
    text.scan(%r{(?:https?://[^/\s)`]+|(?<![^\s(`]))(/(?:api|docs|cli|skill)/[^\s)\]`|>,]*)}).flatten.uniq
      .reject { |path| path.start_with?('/api/v1') }
      .map do |path|
      path.sub('{type}', 'translation').sub('{slug}', 'saheeh-international').sub(/\{\w+\}/, 'tutorials')
    end
  end

  it 'serves /llms.txt and /skill/SKILL.md even with all page groups off, shareable, with no cookie',
     page_groups: [] do
    sign_in create_account

    { '/llms.txt' => 'text/plain', '/skill/SKILL.md' => 'text/markdown' }.each do |path, media_type|
      get path
      expect(response).to have_attributes(status: 200, media_type: media_type)
      headers = response.headers.to_h
      expect(headers).to include('cache-control' => include('public', 's-maxage=86400'), 'etag' => be_present,
                                 'access-control-allow-origin' => '*',)
      expect(headers).not_to have_key('set-cookie')

      get path, headers: { 'If-None-Match' => response.headers['ETag'] }
      expect(response).to have_http_status(:not_modified), path
      expect(response.headers['Set-Cookie']).to be_nil
    end
    expect(response.body).to be_empty

    get '/skill/SKILL.md'
    expect(response.body).to eq(skill)
  end

  describe '/llms.txt' do
    it 'uses the canonical default_url_options origin and ignores X-Forwarded-Host' do
      get '/llms.txt', headers: { 'X-Forwarded-Host' => 'localhost' }

      origin = Content::LlmsTxt.origin
      expect(response.body).to start_with("# Quranic Universal Library (QUL)\n\n> ")
      expect(response.body).to include('## Agent skill', '## Catalog JSON', '## Optional', 'do not call it from an app')
      expect(response.body).to include("#{origin}/skill/SKILL.md", "#{origin}/api/catalog/manifest.json",
                                       "#{origin}/api/catalog/resources/{type}/{slug}.json", '@tarteelai/qul',)
      expect(response.body).not_to include('://localhost/')

      keys = DocsManifest.pages_in_order.map(&:slug) + Catalog::Taxonomy::GUIDES.values
      keys.each { |key| expect(response.body).to include("(#{origin}/docs/#{key}.md)") }
      expect(response.body).to include('Tutorials: Recitation', '[Recitations guide]')
      Catalog::Taxonomy::TYPES.each_key { |type| expect(response.body).to include("- `#{type}`") }
      Kits.all.map(&:key).each { |key| expect(response.body).to include("`qul add --kit #{key}`") }
    end
  end

  it 'names only paths the app routes, and only docs pages that are served' do
    get '/llms.txt'
    paths = site_paths(response.body) + site_paths(skill) + site_paths(DocsPageService::DOCS_DIR.join('api.md').read)
    expect(paths).to include('/skill/SKILL.md', '/cli/authorize', '/api/catalog/setup.json', '/docs/tutorials.md',
                             '/docs/resource-recitations.md',
                             '/api/catalog/resources/translation/saheeh-international.json',)

    paths.each do |path|
      expect { Rails.application.routes.recognize_path(path) }.not_to raise_error, path
      next unless path.match?(%r{\A/docs/.+\.md\z})

      get path
      expect(response).to have_attributes(status: 200, media_type: 'text/markdown'), path
    end
  end

  describe 'the skill' do
    it 'has the frontmatter agents install it by' do
      frontmatter = YAML.safe_load(skill[/\A---\n(.*?)\n---\n/m, 1])

      expect(frontmatter.keys).to eq(['name', 'description'])
      expect(frontmatter['name']).to eq('qul')
      expect(frontmatter['description']).to include('qul.lock').and(match(/\AAdd Quranic data/))
    end

    it 'documents every CLI command, flag and environment variable' do
      cli_source = Rails.root.join('cli', 'src', 'cli.mjs').read
      commands_block = cli_source[/const COMMANDS = \{\n(.*?)\n\}/m, 1]
      commands = commands_block.scan(/^ {2}(?:'([^']+)'|(\w+)):/).map(&:compact).flatten
      flags = commands_block.scan(/options: \{([^}]+)\}/).flatten
        .flat_map { |opts| opts.scan(/(?:'([a-z-]+)'|(\w+)):/).map(&:compact).flatten }.uniq

      expect(commands).to contain_exactly('auth login', 'auth status', 'auth logout', 'search', 'add',
                                          'install', 'check', 'update',)
      commands.each { |command| expect(skill).to include("`qul #{command}") }
      flags.each { |flag| expect(skill).to include("--#{flag}") }
      ['QUL_BASE_URL', 'QUL_TOKEN', 'QUL_CONFIG_DIR', 'QUL_NO_OPEN'].each do |variable|
        expect(skill).to include("`#{variable}")
      end
    end

    it 'shows a valid qul.lock v1 example' do
      lock = JSON.parse(skill[/^```json\n(.*?)^```/m, 1])
      entry = lock['resources'].values.sole

      expect(lock.keys).to eq(['version', 'qul_base_url', 'resources'])
      expect(lock['version']).to eq(1)
      expect(entry.keys).to eq(
        ['type', 'format', 'file_type', 'file_id', 'md5', 'byte_size', 'updated_at', 'local_path', 'extracted',
         'licence',],
      )
    end
  end
end
