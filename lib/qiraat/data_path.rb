# frozen_string_literal: true

require 'fileutils'
require 'open-uri'
require 'uri'

module Qiraat
  # Where the riwayah rake tasks read their upstream files from.
  #
  # QIRAT_DATA_PATH names a copy of every file in config/qiraat_sources.yml,
  # laid out as <source>/<path> (rake qiraat:mirror writes one). It is a URL,
  # such as the CDN folder the copy is uploaded to, or a local directory.
  # Unset, each file comes from its upstream URL in config/qiraat_sources.yml.
  # The checksums pinned there are verified whichever place a file comes from.
  module DataPath
    ENV_NAME = 'QIRAT_DATA_PATH'

    module_function

    def base(env = ENV)
      value = env[ENV_NAME].to_s.strip.chomp('/')
      value.empty? ? nil : value
    end

    def remote?(env = ENV)
      url?(base(env).to_s)
    end

    # Where <source>/<path> is under QIRAT_DATA_PATH, or nil when it is unset.
    def location(source, path, env = ENV)
      root = base(env) or return nil
      return File.join(root, source, path) unless remote?(env)

      "#{root}/#{[source, *path.split('/')].map { |s| URI.encode_uri_component(s) }.join('/')}"
    end

    # Copies a URL or a local file to dest. The copy goes to dest.part first,
    # so a copy that stops halfway leaves no file at dest.
    def copy(from, dest)
      FileUtils.mkdir_p(File.dirname(dest))
      tmp = "#{dest}.part"
      if url?(from)
        URI.parse(from).open('rb', read_timeout: 600, open_timeout: 60) do |remote|
          File.open(tmp, 'wb') { |f| IO.copy_stream(remote, f) }
        end
      else
        FileUtils.cp(from, tmp)
      end
      FileUtils.mv(tmp, dest)
    end

    def url?(value)
      value.to_s.match?(%r{\Ahttps?://})
    end
  end
end
