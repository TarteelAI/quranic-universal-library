# frozen_string_literal: true

namespace :faqs do
  desc 'Add the published FAQ entry on deleting an account, once: skipped when its question exists'
  task account_deletion: :environment do
    faq = Content::AccountDeletionFaq.add
    puts faq ? "faqs:account_deletion: added at position #{faq.position}" : 'faqs:account_deletion: already there'
  end
end
