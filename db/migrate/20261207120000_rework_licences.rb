# frozen_string_literal: true

# Licences become the one place a resource's terms live, linked per resource content.
#
# - The usage lists are renamed and become HTML, so editors can add headings, lists and links.
#   Their old one-item-per-line text becomes a list, and the copyright holders one paragraph per
#   holder. `terms` (the long terms, already HTML) folds into `terms_and_conditions` after the old
#   one-line conditions.
# - `title` is the name users see; every licence that exists now gets its name.
# - `publish_on_qul` says whether resources under the licence may be published on QUL. Every
#   licence that exists now gets true, so nothing leaves the catalog on deploy.
# - resource_licences links a resource content to its licence (one row per content), with the
#   details that differ per resource: credit line, credits, special thanks, source and a note.
#   Most rows carry only the licence. The table is in the CMS database, keyed by
#   resource_content_id, because the content database is never migrated. Rows are copied from
#   the resource_permissions that name a licence, with their credit line and their own terms (as
#   the note). resource_permissions stays: a row without a licence keeps its notice, credit line
#   and terms there, and they must move before the table is dropped.
#
# `down` restores the columns but keeps the HTML the lists were turned into.
class ReworkLicences < ActiveRecord::Migration[8.0]
  LISTS = {
    allowed: :allowed_usage,
    allowed_with_permission: :allowed_usage_with_permission,
    prohibited: :prohibited_usage,
    conditions: :terms_and_conditions,
  }.freeze

  # The usage lists, which become HTML lists.
  HTML_LISTS = [:allowed_usage, :allowed_usage_with_permission, :prohibited_usage].freeze

  def up
    LISTS.each { |from, to| rename_column :licences, from, to }

    add_column :licences, :publish_on_qul, :boolean, null: false, default: false
    execute 'UPDATE licences SET publish_on_qul = TRUE'
    add_column :licences, :title, :string
    execute 'UPDATE licences SET title = name'
    change_column_null :licences, :title, false

    lists_to_html
    remove_column :licences, :terms

    create_table :resource_licences do |t|
      t.integer :resource_content_id, null: false, index: { unique: true }
      t.references :licence, null: false, foreign_key: true
      t.text :attribution
      t.text :credits
      t.text :special_thanks
      t.string :source_url
      t.text :notes

      t.timestamps
    end
    copy_permission_links
  end

  def down
    drop_table :resource_licences

    change_table :licences, bulk: true do |t|
      t.text :terms
      t.remove :publish_on_qul
      t.remove :title
    end
    LISTS.each { |from, to| rename_column :licences, to, from }
  end

  private

  def lists_to_html
    select_all("SELECT id, #{HTML_LISTS.join(', ')}, terms_and_conditions, terms, copyright_holders FROM licences")
      .each do |row|
      sets = html_values(row).map { |column, value| "#{column} = #{connection.quote(value)}" }
      execute "UPDATE licences SET #{sets.join(', ')} WHERE id = #{row['id'].to_i}"
    end
  end

  def html_values(row)
    values = HTML_LISTS.index_with { |column| html_list(row[column.to_s]) }
    values[:terms_and_conditions] = [html_list(row['terms_and_conditions']), row['terms'].presence].compact
      .join("\n").presence
    values[:copyright_holders] = html_holders(row['copyright_holders'])
    values
  end

  def copy_permission_links
    execute <<~SQL.squish
      INSERT INTO resource_licences (resource_content_id, licence_id, attribution, notes, created_at, updated_at)
      SELECT DISTINCT ON (resource_content_id) resource_content_id, licence_id,
        NULLIF(BTRIM(attribution), ''), NULLIF(BTRIM(custom_terms), ''), NOW(), NOW()
      FROM resource_permissions
      WHERE licence_id IS NOT NULL AND resource_content_id IS NOT NULL
      ORDER BY resource_content_id, id
    SQL
  end

  # The old lists held one item per line, some with a bullet; text that is already HTML stays.
  def lines(text)
    text.to_s.lines.map { |line| line.strip.sub(/\A[-*•]\s*/, '') }.compact_blank
  end

  def html?(text)
    text.to_s.match?(%r{</?(p|ul|ol|li|br|div|span|h[1-6]|strong|b|em|i|a|blockquote)\b[^>]*>}i)
  end

  def html_list(text)
    return text.presence if html?(text)

    items = lines(text)
    "<ul>#{items.map { |item| "<li>#{ERB::Util.html_escape(item)}</li>" }.join}</ul>" if items.any?
  end

  # The old page put © before each holder that lacked it.
  def html_holders(text)
    return text.presence if html?(text)

    lines(text).map { |holder| "<p>#{ERB::Util.html_escape(holder.start_with?('©') ? holder : "© #{holder}")}</p>" }
      .join.presence
  end
end
