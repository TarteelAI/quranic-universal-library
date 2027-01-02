# frozen_string_literal: true

# Databases of the pull request previews (AGENTS.md, "Pull request previews").
namespace :preview do
  desc 'Remove personal data from the connected golden_* databases, the templates of the previews'
  task sanitize: :environment do
    PreviewSanitizer.run!
    puts 'Sanitized: no real email address is left.'
  rescue PreviewDatabases::Refused, PreviewSanitizer::Leak => e
    abort e.message
  end

  desc "Check this preview's databases before db:migrate; drop them when they do not fit this image"
  task prepare: :environment do
    PreviewDatabases.prepare!
  rescue PreviewDatabases::Refused, PreviewDatabases::Dropped => e
    abort e.message
  end
end
