module ResourcesHelper
  # A link to a web URL an editor typed; anything else (javascript:, a bare word) stays text.
  def web_link(url, text = url, **)
    url = url.to_s.strip
    url.match?(%r{\Ahttps?://}) ? link_to(text, url, target: '_blank', rel: 'noopener', **) : text
  end

  # Contact for licence permission requests: an email address or a link.
  def licence_contact_link(contact)
    contact = contact.strip
    if contact.match?(URI::MailTo::EMAIL_REGEXP)
      mail_to contact
    elsif contact.match?(%r{\Ahttps?://})
      link_to contact, contact, target: '_blank', rel: 'noopener'
    else
      contact
    end
  end
end
