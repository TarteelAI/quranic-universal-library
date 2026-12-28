# frozen_string_literal: true

require 'clone_helper'
require_relative '../../support/download_files'

# The CMS comment a suggestion leaves on its draft when it changes a tafsir's ayah range.
RSpec.describe Draft::TafsirRangeComment do
  include DownloadFiles

  let(:user) { create_account(role: :admin) }
  let(:tafsir) do
    Tafsir.where(archived: false).where('end_verse_id - start_verse_id BETWEEN 2 AND 10').order(:id).first!
  end
  let(:first_key) { Verse.find(tafsir.start_verse_id).verse_key }

  def suggest(start_id, end_id)
    tafsir.save_suggestions({ start_verse_id: start_id, end_verse_id: end_id, text: tafsir.text }, user)
  end

  def comments(draft)
    ActiveAdmin::Comment.find_for_resource_in_namespace(draft, :cms)
  end

  it 'comments on the draft with links to the ayahs the group lost' do
    draft = suggest(tafsir.start_verse_id + 1, tafsir.end_verse_id)
    comment = comments(draft).sole

    expect(comment.author).to eq(user)
    expect(comment.body).to include(" changed from #{tafsir.group_verse_key_from} - ")
    expect(comment.body).to include(%(<a href="/cms/tafsirs/#{tafsir.id}">this tafsir</a>))
    expect(comment.body).to match(%r{Removed from this group: #{first_key}, which .*<a href="/cms/tafsirs/\d+">})
    expect(comment.body).not_to include('Added to this group')
  end

  it 'leaves no comment when the range stays the same' do
    draft = suggest(tafsir.start_verse_id, tafsir.end_verse_id)

    expect(comments(draft)).to be_empty
  end
end
