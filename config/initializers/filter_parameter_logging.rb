# frozen_string_literal: true

# Be sure to restart your server when you modify this file.

# Configure parameters to be filtered from the log file. Use this to limit dissemination of
# sensitive information. See the ActiveSupport::ParameterFilter documentation for supported
# notations and behaviors.
Rails.application.config.filter_parameters += [
  :passw, :secret, :token, :_key, :crypt, :salt, :certificate, :otp, :ssn,
  # The CLI's one-time authorization code and PKCE verifier (POST /api/cli/token). Anchored, so
  # code_point and code_challenge stay readable.
  /\Acode\z/, :code_verifier,
]
