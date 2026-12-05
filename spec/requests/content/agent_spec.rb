# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

RSpec.describe 'Agent discovery (/llms.txt, /skill/SKILL.md)', type: :request do
  include Devise::Test::IntegrationHelpers
  include DownloadFiles

  let(:skill) { Rails.root.join('config', 'agent', 'SKILL.md').read }
  let(:cli_help) { Rails.root.join('cli', 'src', 'cli.mjs').read[/const HELP = `(.*?)`/m, 1] }

  # The flags of each command in `qul --help`, e.g. { 'add' => ['--kit', '--format', ...] }. An
  # option line that starts with `[` continues the command above it.
  let(:cli_commands) do
    usage = cli_help[/Usage:\n(.*?)\n\n/m, 1].lines
    usage.each_with_object({}) do |line, commands|
      if (command = line[/\A {2}qul (auth \w+|\w+)/, 1])
        commands[command] = line.scan(/--[a-z-]+/)
      elsif line.match?(/\A {3,}\[/)
        commands[commands.keys.last] += line.scan(/--[a-z-]+/)
      end
    end
  end

  # The code a Markdown document shows: the lines of its fenced blocks and its inline code spans.
  def code_in(markdown)
    fenced = markdown.scan(/^```[a-z]*\n(.*?)^```/m).flatten
    inline = markdown.gsub(/^```[a-z]*\n.*?^```/m, '').scan(/`([^`\n]+)`/).flatten
    fenced.flat_map(&:lines) + inline
  end

  # The QUL paths a document links or names, with its placeholders filled in. /api/v1 is named only
  # as the API not to call.
  def site_paths(text)
    text.scan(%r{(?:https?://[^/\s)`]+|(?<![^\s(`]))(/(?:api|docs|cli|skill)/[^\s)\]`|>,]*)}).flatten.uniq
      .reject { |path| path.start_with?('/api/v1') }
      .map do |path|
      path.sub('{type}', 'translation').sub('{slug}', 'saheeh-international').sub(/\{\w+\}/,
                                                                                  'tutorials',)
    end
  end

  def expect_agent_text(media_type)
    expect(response).to have_attributes(status: 200, media_type: media_type)
    headers = response.headers.to_h
    expect(headers).to include('cache-control' => include('public', 's-maxage=86400'), 'etag' => be_present,
                               'access-control-allow-origin' => '*',)
    expect(headers).not_to have_key('set-cookie')
  end

  shared_examples 'agent discovery' do
    it 'serves /llms.txt and /skill/SKILL.md, shareable, from any origin, with no cookie' do
      sign_in create_account

      { '/llms.txt' => 'text/plain', '/skill/SKILL.md' => 'text/markdown' }.each do |path, media_type|
        get path
        expect_agent_text(media_type)
        etag = response.headers['ETag']

        get path, headers: { 'If-None-Match' => etag }
        expect(response).to have_http_status(:not_modified), path
        expect(response.headers['Set-Cookie']).to be_nil
      end
      expect(response.body).to be_empty

      get '/skill/SKILL.md'
      expect(response.body).to eq(skill)
    end
  end

  describe 'with every page group on', page_groups: PageGroups::GROUPS do
    include_examples 'agent discovery'
  end

  describe 'with every page group off', page_groups: [] do
    include_examples 'agent discovery'
  end

  describe '/llms.txt' do
    before { get '/llms.txt' }

    it 'follows llms.txt: a title, a summary, then sections of links' do
      expect(response.body).to start_with("# Quranic Universal Library (QUL)\n\n> ")
      expect(response.body).to include('## Agent skill', '## Catalog JSON', '## Optional')
      expect(response.body).to include('do not call it from an app')
    end

    it 'links the skill, every catalog endpoint, every docs page of config/docs.yml and resource guide as Markdown' do
      base = request.base_url
      expect(response.body).to include("#{base}/skill/SKILL.md", "#{base}/api/catalog/manifest.json",
                                       "#{base}/api/catalog/resources/{type}/{slug}.json",)
      keys = DocsManifest.pages_in_order.map(&:slug) + Catalog::Taxonomy::GUIDES.values
      keys.each { |key| expect(response.body).to include("(#{base}/docs/#{key}.md)") }
      expect(response.body).to include('Tutorials: Recitation', '[Recitations guide]')
    end

    it 'lists every resource type and starter kit' do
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

    it 'shows every qul command, with only the flags `qul --help` lists for it' do
      expect(cli_commands.keys).to contain_exactly('auth login', 'auth status', 'auth logout', 'search', 'add',
                                                   'install', 'check', 'update',)
      used = Hash.new { |hash, key| hash[key] = [] }
      code_in(skill).each do |code|
        code.scan(/\bqul (auth \w+|[a-z]\w*)([^`]*)/) do |command, rest|
          expect(cli_commands).to have_key(command), code
          used[command] += rest.scan(/--[a-z-]+/)
        end
      end

      expect(used.keys).to match_array(cli_commands.keys)
      used.each { |command, flags| expect(flags - cli_commands.fetch(command)).to be_empty, command }
      expect(used.values.flatten.uniq).to match_array(cli_commands.values.flatten.uniq)
    end

    it 'names the environment variables of `qul --help`' do
      variables = cli_help[/Environment:\n(.*)/m, 1].scan(/^ {2}(QUL_\w+)/).flatten

      expect(variables).to include('QUL_TOKEN', 'QUL_BASE_URL')
      variables.each { |variable| expect(skill).to include("`#{variable}") }
    end

    it 'shows a qul.lock with exactly the v1 fields the CLI validates' do
      fields = Rails.root.join('cli', 'src', 'lock.mjs').read[/const FIELDS = \{\n(.*?)\n\}/m, 1]
        .scan(/^ +(\w+): '([^']+)'/).to_h
      lock = JSON.parse(skill[/^```json\n(.*?)^```/m, 1])

      expect(lock.keys).to eq(['version', 'qul_base_url', 'resources'])
      expect(lock['version']).to eq(1)
      entry = lock['resources'].values.sole
      expect(entry.keys).to eq(fields.keys)
      entry.each do |field, value|
        type = { String => 'string', Integer => 'number', NilClass => 'null', TrueClass => 'boolean',
                 FalseClass => 'boolean', }.fetch(value.class)
        expect(fields.fetch(field).split('|')).to include(type), field
      end
    end
  end
end
