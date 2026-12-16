# frozen_string_literal: true

module Content
  # The FAQ entry that tells users how to delete their account (Account::Deletion). FAQs are rows
  # editors keep in the CMS, so `bin/rails faqs:account_deletion` adds this one once, published,
  # after the last numbered entry. It is keyed on the question: when a row with it exists, nothing
  # changes, so an editor's later edits stay.
  module AccountDeletionFaq
    QUESTION = 'How can I delete my QUL account?'
    ANSWER = <<~HTML
      <p>You can delete your account yourself:</p>
      <ol>
        <li>Sign in and open <a href="/profile/edit"><strong>Account settings</strong></a> from the account menu.</li>
        <li>At the bottom of the page, choose <strong>Delete account</strong>.</li>
        <li>Type the email address of your account to confirm, then choose <strong>Delete my account</strong>.</li>
      </ol>
      <p>This cannot be undone. Your account, your download history and your edit access to tools are removed. Resource requests and apps you sent stay on QUL without your name. Download counts of resources are kept, without your account.</p>
      <p>Admin and moderator accounts cannot be deleted this way; ask another admin.</p>
    HTML

    # Returns the new Faq, or nil when the entry already exists.
    def self.add
      return if Faq.exists?(question: QUESTION)

      Faq.create!(question: QUESTION, answer: ANSWER, published: true, position: Faq.maximum(:position).to_i + 1)
    end
  end
end
