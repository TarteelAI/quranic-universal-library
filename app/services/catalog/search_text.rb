# frozen_string_literal: true

module Catalog
  # The text the catalog search matches a resource by, as its TextKey and as its SearchKey.
  # Catalog::Derived computes it with the catalog fields, so a request never folds the whole catalog.
  module SearchText
    Keys = Data.define(:text, :folded)

    module_function

    # `values` are the resource's computed fields, `formats` the format keys of its published files.
    def call(resource, values, tags:, formats:)
      names = names(resource, values, tags)
      Keys.new(text: join(names) { |part| TextKey.call(part) },
               folded: join(names + facts(resource, values, formats)) { |part| SearchKey.call(part) },)
    end

    def join(parts, &)
      parts.compact.map(&).compact_blank.uniq.join(' | ').freeze
    end

    def names(resource, values, tags)
      type = Taxonomy.type(resource.resource_type)
      language = resource.language || resource.resource_content&.language
      [values.display_name, resource.name, type&.label, type&.title, language&.name, language&.native_name, *tags]
    end

    # What the resource's own name does not say: its Arabic names, its group, and the words of its
    # granularity, formats, timing, style, riwayah and lines per page.
    def facts(resource, values, formats)
      [*values.arabic_names, values.group&.title,
       Taxonomy.label(Taxonomy.granularities, resource.cardinality_type),
       *formats.map { |format| Taxonomy.label(Taxonomy.formats, format) },
       Taxonomy.label(Taxonomy.timings, values.timing), values.style, values.riwayah,
       ("#{values.lines} lines" if values.lines),]
    end
  end
end
