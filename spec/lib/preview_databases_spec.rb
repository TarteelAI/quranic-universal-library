# frozen_string_literal: true

require 'clone_helper'

RSpec.describe PreviewDatabases do
  let(:metadata) { ApplicationRecord.connection_pool.internal_metadata }
  let(:applied) { ApplicationRecord.connection_pool.migration_context.get_all_versions }

  def apply_migration_without_a_file
    ApplicationRecord.connection.execute("INSERT INTO schema_migrations VALUES ('1')")
  end

  it 'refuses a database that is not a preview' do
    expect { described_class.prepare! }.to raise_error(PreviewDatabases::Refused, /does not match/)
    expect { PreviewSanitizer.run! }.to raise_error(PreviewDatabases::Refused, /does not match/)
  end

  context 'with the databases of a preview' do
    before do
      allow(described_class).to receive(:check_names!)
      allow(described_class).to receive(:drop!)
    end

    it 'refuses a new copy that holds a real email address' do
      User.first.update_columns(email: 'someone@real.org')

      expect { described_class.prepare! }.to raise_error(PreviewDatabases::Refused, /not sanitized/)
      expect(metadata[PreviewDatabases::BASELINE]).to be_nil
    end

    it 'keeps databases whose migrations without a file came from the template' do
      User.update_all("email = 'user-' || id || '@example.test'")
      apply_migration_without_a_file

      2.times { described_class.prepare! }

      expect(described_class).not_to have_received(:drop!)
    end

    it 'drops databases with a migration the preview applied that the image no longer has' do
      metadata[PreviewDatabases::BASELINE] = applied.join(',')
      apply_migration_without_a_file

      expect { described_class.prepare! }.to raise_error(PreviewDatabases::Dropped, /no longer has migration 1\./)
      expect(described_class).to have_received(:drop!)
    end
  end
end

RSpec.describe PreviewSanitizer do
  subject(:sanitizer) { described_class.new(ApplicationRecord) }

  let(:user) do
    User.new(email: 'someone@real.org', first_name: 'Some', last_name: 'One', role: :moderator, about_me: 'Me',
             password: 'a-real-password',).tap do |user|
      user.skip_confirmation!
      user.save!
    end
  end

  it 'keeps the id and role of a user, and removes the rest and their tokens' do
    CliToken.issue!(user:, name: 'laptop')

    sanitizer.scrub!

    expect(user.reload).to have_attributes(role: 'moderator', email: "user-#{user.id}@example.test",
                                           full_name: 'Preview User', about_me: nil, encrypted_password: '',)
    expect(CliToken.count).to eq(0)
  end

  it 'fails and changes nothing when a real address is left' do
    ApplicationRecord.connection.execute(<<~SQL.squish)
      INSERT INTO admin_todos (description, created_at, updated_at) VALUES ('Ask someone@real.org', now(), now())
    SQL
    user

    expect { ApplicationRecord.transaction(requires_new: true) { sanitizer.scrub! } }
      .to raise_error(PreviewSanitizer::Leak, /admin_todos\.description \(1 rows\)/)
    expect(user.reload.email).to eq('someone@real.org')
  end
end
