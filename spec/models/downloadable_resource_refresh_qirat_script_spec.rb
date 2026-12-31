# frozen_string_literal: true

require 'clone_helper'

# A qira'at script (Warsh, Qaloon) has its own rows, QuranScript::ByVerse and ByWord, and its own
# exports. Refreshing its downloadable resource makes its files again.
RSpec.describe DownloadableResource, '#refresh_export! of a qiraat script' do
  let(:files) { [] }

  before do
    # Collects the exported files instead of uploading them
    allow_any_instance_of(Exporter::DownloadableResources)
      .to receive(:create_download_file) { |_, resource, path, type| files << [resource, type, path] }
    allow_any_instance_of(Exporter::BaseExporter).to receive(:sleep)
  end

  after { files.each { |_, _, path| FileUtils.rm_f(path) } }

  def script(cardinality)
    content = ResourceContent.create!(
      name: 'Spec qiraat script', slug: "spec-qiraat-#{SecureRandom.hex(3)}", approved: true,
      sub_type: ResourceContent::SubType::QuranText, cardinality_type: cardinality,
    )
    described_class.create!(name: content.name, resource_type: 'quran-script', cardinality_type: cardinality,
                            resource_content: content,)
  end

  def row(resource, key)
    { resource_content: resource.resource_content, qirat: QiratType.first, chapter: Chapter.first, verse_number: 1,
      key: key, text: 'Spec text', }
  end

  def expect_files_of(resource, key)
    resource.refresh_export!(false)

    expect(files.map { |file| file.first(2) }).to eq([[resource, 'json'], [resource, 'sqlite']])
    expect(JSON.parse(File.read(files.first.last))[key]).to include('text' => 'Spec text')
  end

  it 'makes the files of an ayah by ayah script' do
    resource = script(ResourceContent::CardinalityType::OneVerse)
    QuranScript::ByVerse.create!(row(resource, '1:1'))

    expect_files_of(resource, '1:1')
  end

  it 'makes the files of a word by word script' do
    resource = script(ResourceContent::CardinalityType::OneWord)
    QuranScript::ByWord.create!(row(resource, '1:1:1').merge(word_number: 1))

    expect_files_of(resource, '1:1:1')
  end
end
