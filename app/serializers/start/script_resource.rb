# frozen_string_literal: true

module Start
  # A script family of the guided setup, with the script the home page's card shows for it as its
  # sample (Catalog::Samples labels are the family keys).
  class ScriptResource < ApplicationResource
    typelize key: :string, label: :string, blurb: :string
    attributes :key, :label, :blurb

    typelize sample: { nullable: true }
    one :sample, resource: ScriptSampleResource, source: proc {
      Catalog::Samples.new.scripts.find { |label, _script| label.casecmp?(key) }&.last
    }
  end
end
