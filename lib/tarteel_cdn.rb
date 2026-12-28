# frozen_string_literal: true

# Uploads the JSON files the Tarteel app downloads (translations and tafsirs) to its CDN bucket.
#
# Every setting is an environment variable. A TARTEEL_CDN_* variable that is not set falls back
# to the QUL storage one, which is where the asset manifest (ExportAssetsManifest) is uploaded:
#
#   TARTEEL_CDN_BUCKET, TARTEEL_CDN_ACCESS_KEY, TARTEEL_CDN_ACCESS_KEY_SECRET,
#   TARTEEL_CDN_REGION, TARTEEL_CDN_ENDPOINT   (else the QUL_STORAGE_* variable of the same name)
#   TARTEEL_CDN_HOST                           (public host of the bucket, else CDN_HOST)
#   TARTEEL_CDN_TRANSLATIONS_PATH              (folder of the files, default "translations")
class TarteelCdn
  class NotConfigured < StandardError; end

  REQUIRED = ['BUCKET', 'ACCESS_KEY', 'ACCESS_KEY_SECRET', 'ENDPOINT'].freeze
  DEFAULT_PATH = 'translations'

  def self.setting(name)
    ENV["TARTEEL_CDN_#{name}"].presence || ENV["QUL_STORAGE_#{name}"].presence
  end

  def self.host
    (ENV['TARTEEL_CDN_HOST'].presence || ENV.fetch('CDN_HOST', nil)).to_s.chomp('/')
  end

  def self.path
    ENV['TARTEEL_CDN_TRANSLATIONS_PATH'].presence || DEFAULT_PATH
  end

  # The public URL of a file of this name
  def self.url_for(file_name)
    "#{host}/#{path}/#{file_name}"
  end

  # Uploads the file under file_name and returns its public URL
  def upload(file_path, file_name, content_type: 'application/json')
    missing = REQUIRED.reject { |name| self.class.setting(name) }
    if missing.any?
      names = missing.map { |name| "TARTEEL_CDN_#{name}" }.join(', ')
      raise NotConfigured, "Set #{names} to upload to the Tarteel CDN."
    end

    bucket.object("#{self.class.path}/#{file_name}").upload_file(file_path, content_type: content_type)
    self.class.url_for(file_name)
  end

  private

  def bucket
    Aws::S3::Resource.new(
      access_key_id: self.class.setting('ACCESS_KEY'),
      secret_access_key: self.class.setting('ACCESS_KEY_SECRET'),
      region: self.class.setting('REGION') || 'us-east-1',
      endpoint: self.class.setting('ENDPOINT'),
      force_path_style: true,
    ).bucket(self.class.setting('BUCKET'))
  end
end
