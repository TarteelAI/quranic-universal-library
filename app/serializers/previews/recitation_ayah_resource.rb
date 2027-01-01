# frozen_string_literal: true

module Previews
  # One ayah of a recitation preview: its text and its words (none when the recording is not in the
  # riwayah of the text), the track it is in, its times in that track (milliseconds; null when
  # unknown, `to` null for the end of the track) and the times of its words, [word number, from, to].
  class RecitationAyahResource < RecitationPassageResource
    typelize number: :number, text: [:string, { nullable: true }]
    attributes :number, :text
  end
end
