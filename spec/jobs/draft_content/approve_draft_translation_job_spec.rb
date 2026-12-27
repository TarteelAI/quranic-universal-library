# frozen_string_literal: true

require 'clone_helper'

RSpec.describe DraftContent::ApproveDraftTranslationJob do
  # a translation that has no drafts in the clone, so the job reads only this example's drafts
  let(:resource) do
    drafted = Draft::Translation.distinct.pluck(:resource_content_id)
    id = Translation.where.not(resource_content_id: drafted).where(footnotes_count: [0, nil])
      .group(:resource_content_id).having('COUNT(*) > 2').pick(:resource_content_id)
    ResourceContent.find(id)
  end
  let(:live) { Translation.where(resource_content_id: resource.id).reorder(:verse_id).limit(3).to_a }

  before do
    # the hooks recount the whole resource and language; they are not what these examples are about
    allow_any_instance_of(described_class).to receive(:run_post_import_tasks)
  end

  def draft_for(translation, text)
    draft = Draft::Translation.create!(resource_content_id: resource.id, verse_id: translation.verse_id,
                                       translation_id: translation.id, current_text: translation.text,)
    # past the formatter, so the draft holds exactly this text
    draft.update_columns(draft_text: text)
    draft
  end

  it 'updates a changed ayah and keeps the live translation of an ayah that has no draft' do
    changed, untouched = live.first(2)
    revised = "#{changed.text} (revised)"
    kept = untouched.text
    draft = draft_for(changed, revised)

    expect { described_class.perform_now(resource.id) }
      .not_to(change { Translation.where(resource_content_id: resource.id).count })

    expect(changed.reload.text).to eq(revised)
    expect(untouched.reload.text).to eq(kept)
    expect(draft.reload).to be_imported
  end

  it 'writes nothing to a live translation whose text is exactly the draft' do
    same = live.first
    draft = draft_for(same, same.text)
    allow(Translation).to receive(:upsert_all).and_call_original
    allow(Translation).to receive(:insert_all).and_call_original

    expect { described_class.perform_now(resource.id) }.not_to(change { same.reload.updated_at })

    expect(Translation).not_to have_received(:upsert_all)
    expect(Translation).not_to have_received(:insert_all)
    expect(draft.reload).to be_imported
  end

  it 'approves one identical draft without saving the live translation' do
    same = live.first
    draft = draft_for(same, same.text)

    expect { draft.import! }.not_to(change { same.reload.updated_at })
    expect(draft.reload).to be_imported
  end

  it 'updates a live footnote the draft names instead of adding a copy' do
    translation = live.first
    footnote = FootNote.create!(translation: translation, text: 'old note', language_id: resource.language_id,
                                language_name: 'x', resource_content_id: resource.id,)
    text = %(#{translation.text} <sup foot_note="#{footnote.id}">1</sup>)
    translation.update_columns(text: text)
    draft = draft_for(translation, text)
    Draft::FootNote.create!(draft_translation_id: draft.id, foot_note_id: footnote.id, draft_text: 'new note')

    expect { described_class.perform_now(resource.id) }
      .not_to(change { FootNote.where(translation_id: translation.id).count })

    expect(footnote.reload.text).to eq('new note')
    expect(translation.reload.text).to eq(text)
  end

  it 'deletes a live footnote the draft no longer has' do
    translation = live.first
    plain = translation.text
    footnote = FootNote.create!(translation: translation, text: 'old note', language_id: resource.language_id,
                                language_name: 'x', resource_content_id: resource.id,)
    translation.update_columns(text: %(#{plain} <sup foot_note="#{footnote.id}">1</sup>))
    draft = draft_for(translation, plain)
    draft.update_columns(meta_data: { 'removed-foot-note-ids' => [footnote.id] })

    described_class.perform_now(resource.id)

    expect(FootNote.where(id: footnote.id)).to be_empty
    expect(translation.reload.text).to eq(plain)
  end
end
