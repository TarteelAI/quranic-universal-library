# frozen_string_literal: true

module Previews
  # The first records of a record type on a card (Previews::Card), each a label with its Arabic, a
  # line of plain text and its first tag, any of which may be absent.
  class CardRecordsResource < ApplicationResource
    RECORDS = 3
    TEXT_LIMIT = 160

    class CardRecordResource < ApplicationResource
      typelize key: :string, label: :string, arabic: [:string, { nullable: true }],
               text: [:string, { nullable: true }], tag: [:string, { nullable: true }]
      attributes :key, :label, :arabic
      attribute(:text) do |record|
        (record.text.presence || Previews.plain(record.html).squish.presence)&.truncate(TEXT_LIMIT, separator: ' ')
      end
      attribute(:tag) { |record| record.tags.first }
    end

    typelize kind: [:string, { enum: ['records'] }]
    attribute(:kind) { 'records' }

    one :locale, resource: LocaleResource
    many :records, source: proc { records.first(RECORDS) }, resource: CardRecordResource
  end
end
