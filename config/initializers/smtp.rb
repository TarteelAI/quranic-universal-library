env = Rails.env
Rails.application.configure do
  # Staging skips mail when SMTP is not configured.
  config.action_mailer.perform_deliveries = !env.test?

  if env.staging? || env.production?
    ActionMailer::Base.smtp_settings = {
      address: ENV.fetch('SMTP_ADDRESS', nil),
      port: ENV.fetch('SMTP_PORT', nil),
      # authentication: ENV['SMTP_AUTHENTICATION'].to_sym,
      user_name: ENV.fetch('SMTP_USERNAME', nil),
      password: ENV.fetch('SMTP_PASSWORD', nil),
      enable_starttls_auto: true,
    }
  elsif env.development?
    # letter_opener is a development gem; test keeps :test from config/environments/test.rb.
    config.action_mailer.delivery_method = :letter_opener
  end
end
