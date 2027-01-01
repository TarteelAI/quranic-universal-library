# frozen_string_literal: true

require 'clone_helper'

RSpec.describe Catalog::BackfillManifest do
  let(:path) { Rails.root.join('tmp', "backfill-manifest-#{Process.pid}.csv") }

  after { FileUtils.rm_f(path) }

  before do
    used = DownloadableResource.where.not(resource_content_id: nil).pluck(:resource_content_id)
    free = ResourceContent.where.not(id: used).order(:id)
    @contents = free.limit(4).to_a
  end

  # The manifest names a resource by its slug, which catalog:backfill gives.
  def give_slugs
    Catalog::Backfill.run
    Catalog::Derived.reset
  end

  def tafsir(slug, tag)
    content = @contents.shift
    content.update_columns(meta_data: { 'exported-tag' => tag })
    DownloadableResource.create!(name: slug.titleize, slug:, resource_type: 'tafsir', cardinality_type: '1_ayah',
                                 published: true, resource_content: content,)
  end

  def manifest
    described_class.write(path)
    CSV.read(path, headers: true)
  end

  def approve(slugs)
    rows = manifest.map do |row|
      row['approved'] = 'yes' if slugs.include?(row['slug'])
      row
    end
    CSV.open(path, 'w', write_headers: true, headers: described_class::HEADERS) { |csv| rows.each { |row| csv << row } }
  end

  def apply = described_class.apply(path, dry_run: false)

  # A manifest of one approved row.
  def write_row(resource, field, value)
    CSV.open(path, 'w', write_headers: true, headers: described_class::HEADERS) do |csv|
      csv << [resource.resource_type, resource.slug, resource.name, field, value, nil, 'yes']
    end
  end

  # A published recitation that records no riwayah, and the row of its content.
  def unrecorded
    give_slugs
    resource = DownloadableResource.published.where(resource_type: 'recitation').where.not(slug: nil)
      .find { |entry| entry.catalog_riwayah.nil? }
    content = { resource_content_id: resource.resource_content_id }
    [resource, Audio::Recitation.find_by(content) || Recitation.find_by(content)]
  end

  def row_of(slug, field) = manifest.find { |row| row['slug'] == slug && row['field'] == field }

  it 'proposes a tafsir work only where versions in other languages share the export tag' do
    tafsir('zz-one', 'aa-tafsir-zz-sample')
    tafsir('zz-two', 'bb-tafsir-zz-sample')
    tafsir('zz-alone', 'aa-tafsir-zz-single')

    expect(row_of('zz-one', 'group').to_h).to include('value' => 'Tafsir Zz Sample', 'approved' => nil)
    expect(row_of('zz-alone', 'group').to_h).to include('value' => nil, 'source' => nil)
  end

  it 'stores the approved rows once: a second run changes nothing, and the next manifest leaves them out' do
    first = tafsir('zz-one', 'aa-tafsir-zz-sample')
    second = tafsir('zz-two', 'bb-tafsir-zz-sample')
    content = first.resource_content.attributes
    approve(['zz-one', 'zz-two'])

    expect(apply).to have_attributes(changes: [have_attributes(slug: 'zz-one'), have_attributes(slug: 'zz-two')],
                                     skipped: [],)
    expect([first, second].map { |resource| resource.reload.catalog_group.title }.uniq).to eq(['Tafsir Zz Sample'])
    expect(apply).to have_attributes(changes: [], skipped: [/set already/, /set already/])
    expect(row_of('zz-one', 'group')).to be_nil
    expect(ResourceContent.find(first.resource_content_id).attributes).to eq(content)
  end

  it 'stores nothing an editor did not approve' do
    tafsir('zz-one', 'aa-tafsir-zz-sample')
    tafsir('zz-two', 'bb-tafsir-zz-sample')
    manifest
    expect(apply.changes).to be_empty
  end

  it 'lists a recitation with no riwayah without a proposal, never as Hafs, unless its twin records one' do
    give_slugs
    described_class.missing.select { |row| row.field == :riwayah && row.value }.each do |row|
      expect(row.source).to eq(:twin)
    end
    blank = DownloadableResource.published.where(resource_type: 'recitation')
      .find { |entry| entry.catalog_riwayah.nil? }
    expect(blank).to be_present
    expect(described_class.missing.find { |row| row.resource.id == blank.id && row.field == :riwayah }).to be_present
  end

  it 'takes only names the catalog knows for a reciter, a style and a riwayah' do
    recitation, = unrecorded
    store = lambda do |value|
      write_row(recitation, 'riwayah', value)
      apply
    end

    expect(store.call('No such riwayah')).to have_attributes(changes: [], skipped: [/no row of this name/])
    expect(store.call('warsh').changes.size).to eq(1)
    resource = DownloadableResource.find(recitation.id)
    expect(resource.catalog_riwayah).to eq('Warsh')
    # The preview follows: no Hafs text beside it.
    expect(Previews::Card.for(resource)).to include('hafs' => false, 'riwayah' => 'Warsh')
  end

  it 'writes nothing unless told to, and says what it would change with the value before' do
    resource = tafsir('zz-one', 'aa-tafsir-zz-sample')
    resource.update!(meta_data: { 'group' => '', 'display-name' => 'Zz' })
    write_row(resource, 'group', 'Tafsir Zz')
    expected = have_attributes(type: 'tafsir', slug: 'zz-one', field: 'group', previous: '', value: 'Tafsir Zz')

    expect { expect(described_class.apply(path).changes).to match([expected]) }
      .not_to(change { resource.reload.attributes })
    expect(apply.changes).to match([expected])
    expect(resource.reload.meta_data).to eq('group' => 'Tafsir Zz', 'display-name' => 'Zz')
  end

  it 'refuses a value the content row links, and does not list it, even where the card shows none' do
    resource, recitation = unrecorded
    # An older version has no card to group on, so its reciter does not show.
    resource.update!(meta_data: (resource.meta_data || {}).merge('status' => 'legacy'))
    linked = Reciter.where.not(id: recitation.reciter_id).order(:id).first
    recitation.update_columns(reciter_id: linked.id)
    expect(resource.reload.catalog_group).to be_nil
    write_row(resource, 'reciter', Reciter.where.not(id: linked.id).order(:id).first.name)

    expect(apply).to have_attributes(changes: [], skipped: [/reciter: set already/])
    expect(resource.reload.meta_value('reciter')).to be_nil
    expect(row_of(resource.slug, 'reciter')).to be_nil
  end

  it 'gives the card preview a new version, so no cache shows the old one' do
    resource, = unrecorded
    resource.update_columns(updated_at: 1.day.ago)
    write_row(resource, 'riwayah', 'Warsh')

    expect { apply }.to change { Previews::Card.version(resource.reload) }.and(change { resource.reload.updated_at })
  end

  it 'refuses a name several rows have' do
    resource, recitation = unrecorded
    recitation.update_columns(reciter_id: nil)
    2.times { Reciter.new(name: 'Zz Same Name').save!(validate: false) }
    write_row(resource, 'reciter', 'zz same name')

    expect(apply).to have_attributes(changes: [], skipped: [/2 rows have this name/])
  end
end
