# frozen_string_literal: true

module Catalog
  # The labels of every search filter value and sort. The object holds the catalog's languages and
  # the names of its styles, riwayat and tafsir works; the other vocabularies come from
  # Catalog::Taxonomy.
  class VocabulariesResource < ApplicationResource
    many :types, source: proc { Taxonomy.types }, resource: TypeOptionResource
    many :languages, resource: LanguageResource
    many :script_families, source: proc { Taxonomy.script_families }, resource: OptionResource
    many :formats, source: proc { Taxonomy.formats }, resource: OptionResource
    many :granularities, source: proc { Taxonomy.granularities }, resource: OptionResource
    many :timings, source: proc { Taxonomy.timings }, resource: OptionResource
    many :renderings, source: proc { Taxonomy.renderings }, resource: OptionResource
    many :font_uses, source: proc { Taxonomy.font_uses }, resource: OptionResource
    many :styles, source: proc { fetch(:names)[:style] }, resource: OptionResource
    many :riwayat, source: proc { fetch(:names)[:riwayah] }, resource: OptionResource
    many :works, source: proc { fetch(:names)[:work] }, resource: OptionResource
    many :statuses, source: proc { Taxonomy.statuses }, resource: OptionResource
    many :sorts, source: proc { Taxonomy.sorts }, resource: OptionResource
  end
end
