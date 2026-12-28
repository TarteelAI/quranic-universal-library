# frozen_string_literal: true

# TypeScript prop types from the Alba serializers in app/serializers, and typed route helpers
# for the routes the new pages link to. Both are committed; `bin/rails typelizer:check` fails
# when they are stale.
Typelizer.configure do |config|
  config.output_dir = Rails.root.join('app', 'frontend', 'types', 'serializers')
  config.types_import_path = '@/types/serializers'

  config.routes.enabled = true
  config.routes.output_dir = Rails.root.join('app', 'frontend', 'routes')
  config.routes.include = [
    %r{\A/__dev/},
    %r{\A/users/sign_(in|out)\z},
    # The Devise pages the sign-in page links to, and the posts of the Devise forms.
    ->(route) { route[:verb] == 'get' && route[:path].match?(%r{\A/users/(sign_up|(password|confirmation|unlock)/new)\z}) },
    ->(route) { route[:verb] == 'post' && route[:path].match?(%r{\A/users(/password|/confirmation|/unlock)?\z}) },
    ->(route) { route[:verb] == 'patch' && route[:path] == '/users/password' },
    %r{\A/\z},
    %r{\A/spotlight\z},
    %r{\A/bundle\z},
    %r{\A/apps\z},
    %r{\A/start\z},
    %r{\A/docs(/:key|/search-index)?\z},
    %r{\A/changelog(/:id)?\z},
    %r{\A/requests(/:id/vote)?\z},
    %r{\A/profile(/edit|/cli_tokens/:id)?\z},
    %r{\A/tools\z},
    %r{\A/search\z},
    %r{\A/ayah/:key\z},
    %r{\A/exports(/images|/word|/ayah|/mushaf_page|/mushaf)?\z},
    # The catalog, its type pages, the resource detail pages, card previews and file downloads.
    lambda { |route|
      route[:verb] == 'get' &&
        route[:path].match?(%r{\A/resources(/:type(/:(id|slug)(/download/:file_id|/preview)?)?)?\z})
    },
  ]
end
