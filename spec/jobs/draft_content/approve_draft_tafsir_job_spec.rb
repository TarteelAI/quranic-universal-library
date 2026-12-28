# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# What approving draft tafsirs reports, and the Tarteel JSON of a tafsir (TarteelExport)
RSpec.describe DraftContent::ApproveDraftTafsirJob do
  include DownloadFiles

  # a tafsir that has no drafts in the clone, so the job reads only this example's drafts
  let(:resource) do
    drafted = Draft::Tafsir.distinct.pluck(:resource_content_id)
    ResourceContent.find(Tafsir.where.not(resource_content_id: drafted).pick(:resource_content_id))
  end
  let(:live) { Tafsir.where(resource_content_id: resource.id, archived: false).reorder(:verse_id).limit(2).to_a }

  before do
    # the hooks check the whole tafsir; they are not what these examples are about
    allow_any_instance_of(described_class).to receive(:run_post_import_tasks)
  end

  def draft_for(tafsir, text)
    draft = Draft::Tafsir.create!(
      resource_content_id: resource.id, verse_id: tafsir.verse_id, tafsir_id: tafsir.id, verse_key: tafsir.verse_key,
      start_verse_id: tafsir.start_verse_id, end_verse_id: tafsir.end_verse_id,
      group_tafsir_id: tafsir.group_tafsir_id, current_text: tafsir.text,
    )
    # past the callbacks, so the draft holds exactly this text
    draft.update_columns(draft_text: text)
    draft
  end

  it 'returns how many ayahs it updated and left unchanged' do
    changed, same = live
    ayahs = live.map { |tafsir| [tafsir.group_verses_count.to_i, 1].max }
    draft_for(changed, "#{changed.text} (revised)")
    draft_for(same, same.text)

    stats = described_class.perform_now(resource.id)

    expect(stats).to eq(updated: ayahs.first, created: 0, unchanged: ayahs.last, verse_keys: [changed.verse_key])
    expect(changed.reload.text).to end_with('(revised)')
  end

  it 'exports and uploads the Tarteel JSON of a tafsir' do
    cdn = instance_double(TarteelCdn)
    allow(TarteelCdn).to receive(:new).and_return(cdn)
    allow(cdn).to receive(:upload) { |_path, name| "https://cdn.example.test/translations/#{name}" }
    # the real export reads every ayah of the tafsir, which takes minutes on the clone
    allow_any_instance_of(TarteelExport::TafsirFile).to receive(:export_data) do |job|
      File.write(job.file_name, '{"1:1":{"text":"spec"}}')
    end

    export = TarteelExport.new(resource, user: create_account(role: :admin))
    result = export.export
    export.upload

    expect(result).to have_attributes(format: nil, byte_size: 23, version: resource.reload.updated_at.to_i)
    expect(File.basename(result.path)).to eq(result.file_name)
    expect(result.url).to eq("https://cdn.example.test/translations/#{result.file_name}")
    expect(resource.meta_value('exported-version')).to eq(result.version)
    expect(resource.meta_value('exported-file-size-bytes')).to eq(23)
  ensure
    FileUtils.rm_rf(Export::TafsirJob::STORAGE_PATH)
  end
end
