source 'https://rubygems.org'
git_source(:github) { |repo| "https://github.com/#{repo}.git" }

ruby ">= 3.3.3", "<= 3.3.14"

gem 'concurrent-ruby', '>= 1.3.7'
# Bundle edge Rails instead: gem 'rails', github: 'rails/rails'
gem "rails", "~> 8.1.4"
gem "nokogiri", '~> 1.19.4', require: false

# Use postgresql as the database for Active Record
gem "pg", "~> 1.3.5"
gem "sqlite3", "~> 2.1"

# Use the Puma app server [https://github.com/puma/puma]
gem "puma", ">= 5.6.4"

gem 'pandas', require: false
gem 'ffi-hunspell', require: false
gem 'engtagger', require: false

# Use Uglifier as compressor for JavaScript assets
gem 'uglifier', '>= 1.3.0'

# Markdown parser
gem 'redcarpet', require: false
gem 'activerecord-import', require: false

# Build JSON APIs with ease [https://github.com/rails/jbuilder]
gem "jbuilder", "~> 2.13"

gem 'addressable', require: false

# Use Kredis to get higher-level data types in Redis [https://github.com/rails/kredis]
# gem "kredis"

# Use Redis adapter to run Action Cable in production
gem "redis", "~> 5.4"

# Use ActiveModel has_secure_password
# gem 'bcrypt', '~> 3.1.7'

# Detect language from text

# Image processing. image_processing 2.x no longer pulls in ruby-vips, which Active Storage's
# :vips variant processor and image analyzer need.
gem 'image_processing', '>= 2.3.1', '< 3', require: false
gem 'ruby-vips', require: false

# Admin panel
gem 'activeadmin', '~> 3.2.3'
gem 'activeadmin-searchable_select', '>= 1.8.0'
gem 'paper_trail', '>= 15.0.0'

gem 'rails-html-sanitizer', '>= 1.4.2'
gem 'pdf-reader', require:  false
gem "typhoeus", require:  false

gem "docx", "~> 0.13.0", require: false

# authentication
gem 'devise', '>= 5.0.4'

gem 'cancancan'
gem 'csv', require: false

# metadata for audio file
gem 'streamio-ffmpeg', '~> 3.0', require:  false
gem 'dalli'
gem 'diffy'

gem "chartkick"
gem "groupdate"

# For Slug generation
gem 'babosa', require: false

gem 'unicode-name', require: false

# exception tracking
gem "stackprof"

gem "sentry-ruby", '~> 6.1.2'
gem 'sentry-rails', '~> 6.1.2'
gem 'sentry-sidekiq', '~> 6.1.2'

group :development do
  # Gems we used for optimizing fonts. Might need them in future.
  # gem 'convert_font'
  # gem 'svg_optimizer'
  # gem 'htmlentities'
  gem 'benchmark-ips', require: false
  gem 'dotenv'

  gem 'rubocop'
  gem 'rubocop-rails'
  gem 'rubocop-performance'
  gem 'rubocop-rspec'

  gem 'mechanize', require: false

  # Access an IRB console on exception pages or by using <%= console %> anywhere in the code.
  gem 'web-console'
  gem 'annotate'
  gem 'pry'

  # Add speed badges [https://github.com/MiniProfiler/rack-mini-profiler]
  # gem "rack-mini-profiler", ">= 2.3.3"
  # preview email on development
  gem "letter_opener"
end

group :production do
  # `request.remote_ip` is the visitor behind Cloudflare, not the edge server (rate limits, sign-in
  # addresses). Reads Cloudflare's ranges from www.cloudflare.com, else uses the ones it ships.
  gem 'cloudflare-rails', '~> 8.1'
end

gem 'rest-client'

gem 'sidekiq', '~> 7.2.4'
gem 'sidekiq-scheduler', '~> 5.0.3'
gem 'sidekiq-status', '~> 3.0.3'

gem 'tzinfo-data'

# Switch between users
gem 'pagy', '>= 4.3.0'
gem 'pretender'

# Reduces boot times through caching; required in config/boot.rb
gem "bootsnap", ">= 1.4.4", require: false

# The original asset pipeline for Rails [https://github.com/rails/sprockets-rails]
gem "sprockets-rails", ">= 3.4.1"

# Hotwire's SPA-like page accelerator [https://turbo.hotwired.dev]
gem "turbo-rails", ">= 0.9.0"

# Hotwire's modest JavaScript framework [https://stimulus.hotwired.dev]
gem "stimulus-rails", ">= 0.7.3"

# Bundle and process CSS [https://github.com/rails/cssbundling-rails]
gem "cssbundling-rails", ">= 0.2.7"

# Bundle and transpile JavaScript [https://github.com/rails/jsbundling-rails]
gem "jsbundling-rails", ">= 0.2.2"

# New pages: Inertia + React through Vite (app/frontend), props from Alba serializers
gem 'vite_rails', '~> 3.11.1'
gem 'inertia_rails', '~> 3.23.0'
gem 'alba', '~> 4.0'
gem 'alba-inertia', '~> 0.1.4'
gem 'typelizer', '~> 0.14.0'

gem 'sassc-rails', '2.1.2'

# Use Rack CORS for handling Cross-Origin Resource Sharing (CORS), making cross-origin AJAX possible
gem "rack-cors"
gem 'props_template'

gem "ruby-lokalise-api", "~> 4.5.1", require: false

gem "kredis", "~> 1.3"
gem "oj", "~> 3.14"
gem "aws-sdk-s3", "~> 1.130"
gem "rubyzip", "~> 3.4", require: false
gem "cld3", "~> 3.6", require: false
gem "diff-lcs", "~> 1.5", require: false

gem 'strscan', '~> 3.0.9'
gem "tailwindcss-rails", "~> 2.7"
gem "escompress", "~> 1.0"

gem "inline_svg", "~> 1.10"
gem "view_component", "~> 4.9"

group :test do
  gem 'rspec-rails', '~> 7.1'
end
