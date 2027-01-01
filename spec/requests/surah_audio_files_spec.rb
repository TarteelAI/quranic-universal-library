# frozen_string_literal: true

require 'clone_helper'
require_relative '../support/download_files'

# The letters the segment builder asks for. The rows are made here.
RSpec.describe 'Letter segments of a surah recitation', type: :request do
  include DownloadFiles
  include Devise::Test::IntegrationHelpers

  let(:letters) { [[1, 'بِ', 0, 90], [1, 'سْ', 90, 120]] }
  let(:held) { Audio::LetterTimings::LICENCE_HOLD.first }
  let(:mistimed) { Audio::LetterTimings::MISTIMED_SURAHS.transform_values(&:first).first }

  # The letters the endpoint answers with for the first ayah of a surah whose row has `letters`.
  def served(recitation_id, chapter_id)
    Audio::Segment.find_by!(audio_recitation_id: recitation_id, verse_key: "#{chapter_id}:1")
      .update_columns(letter_segments: letters)
    get "/surah_audio_files/#{recitation_id}/letter_segments.json", params: { chapter_id:, from: 1, to: 1 }
    response.parsed_body['letter_segments']
  end

  it 'gives everyone the letters that may be served, and no others' do
    expect(served(mistimed.first, 1)).to eq('1:1' => letters)
    expect(served(*mistimed)).to eq("#{mistimed.last}:1" => [])
    expect(served(held, 1)).to eq('1:1' => [])
  end

  it 'gives who may edit the timings every letter' do
    sign_in create_account(role: :super_admin)

    expect(served(held, 1)).to eq('1:1' => letters)
    expect(served(*mistimed)).to eq("#{mistimed.last}:1" => letters)
  end
end
