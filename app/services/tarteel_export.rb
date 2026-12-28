# frozen_string_literal: true

# Exports the JSON file of a translation or tafsir that the Tarteel app downloads, uploads it to
# the CDN (UploadToCdn, the bucket the asset manifest is uploaded to) and records the exported
# version on the resource, where the asset manifest, the resource page and the translation diffs
# read it.
#
# The file is the one the "Export data" form of the CMS makes (Export::TranslationJob,
# Export::TafsirJob), named <key>-<version>.json. The version is the resource's update time.
class TarteelExport
  FORMATS = {
    'text_chunks' => 'Text chunks (new JSON)',
    'nested_array' => 'Nested array (old JSON)',
  }.freeze
  DEFAULT_FORMAT = 'text_chunks'
  # The folder of the files on the CDN; the asset manifest builds their URLs with it
  CDN_FOLDER = 'translations'

  Result = Struct.new(:path, :file_name, :key, :version, :previous_version, :byte_size, :format, :url,
                      keyword_init: true,)

  # The export jobs as they are, minus what they do for the form: no bzip2, no email of the file
  class TranslationFile < Export::TranslationJob
    protected

    def compress
      nil
    end
  end

  class TafsirFile < Export::TafsirJob
    protected

    def compress
      nil
    end

    def send_email(*)
      nil
    end
  end

  attr_reader :resource, :user, :format

  def initialize(resource, user:, format: nil)
    @resource = resource
    @user = user
    @format = FORMATS.key?(format) ? format : DEFAULT_FORMAT
  end

  # Writes the file on this server
  def export
    path = resource.tafsir? ? export_tafsir : export_translation
    name, version = File.basename(path, '.json').rpartition('-').values_at(0, 2)
    resource.reload
    # The manifest builds the file's URL from the tag, so a resource that has one keeps it
    key = resource.meta_value('exported-tag').presence || name

    @result = Result.new(path: path, key: key, version: version.to_i, file_name: "#{key}-#{version}.json",
                         previous_version: resource.meta_value('exported-version').presence,
                         byte_size: File.size(path), format: translation_format,)
  end

  # Uploads the exported file and records its version, without moving the resource's update time
  def upload
    @result.url = UploadToCdn.new.upload(@result.path, "#{CDN_FOLDER}/#{@result.file_name}")

    resource.set_meta_value('exported-version', @result.version)
    resource.set_meta_value('exported-tag', @result.key)
    resource.set_meta_value('exported-file-size-bytes', @result.byte_size)
    resource.update_columns(meta_data: resource.meta_data)
    @result
  end

  private

  # The name of the chosen format; a tafsir has one format
  def translation_format
    FORMATS[format] unless resource.tafsir?
  end

  def export_translation
    job = TranslationFile.new
    job.perform(resource.id, nil, format == 'nested_array')
    job.file_name
  end

  def export_tafsir
    job = TafsirFile.new
    job.perform(resource.id, nil, user.id)
    job.file_name
  end
end
