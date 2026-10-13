class ResourcePresenter < ApplicationPresenter

  def resource_permission
    resource.resource_content&.resource_permission
  end

  def resource_licence
    Catalog::ResourcePage.published_licence(resource)
  end

  def licence
    resource_licence&.licence
  end

  def data_source
    resource.resource_content&.data_source
  end

  def font_assets(downloadable = resource)
    @font_assets ||= {}
    @font_assets[downloadable.id] ||= build_font_assets(downloadable)
  end

  def build_font_assets(downloadable)
    resource_content = downloadable.resource_content
    sample_text = resource_content.meta_value('text')
    font_face = resource_content.meta_value('font-face')

    font_base_path = resource_content.meta_value('ttf')
    font_format = 'ttf'
    font_extension = '.ttf'

    unless font_base_path.present?
      font_base_path = resource_content.meta_value('woff2')
      font_format = 'woff2'
      font_extension = '.woff2'
    end

    unless font_base_path.present?
      font_base_path = resource_content.meta_value('woff')
      font_format = 'woff'
      font_extension = '.woff'
    end

    unless font_base_path.present?
      font_base_path = resource_content.meta_value('otf')
      font_format = 'otf'
      font_extension = '.otf'
    end

    preview_pattern = resource_content.meta_value('preview-pattern') ||
                      resource_content.meta_value('preview_pattern')

    # V1/V2 Mushaf fonts ship one file per Quran page, named p1..p604 inside the
    # directory recorded in the meta. Their font-face is stored as "p1-v1".
    page_based_font = font_face.to_s.match?(/\Ap\d+-v/)
    page_number = nil
    # the glyph script whose faces these are (font_css_class "p{page}-v1"), and the page count of its mushafs
    total_pages = (page_based_font && Script.glyph.find_by(font_css_class: font_face.to_s.sub(/\Ap\d+/, 'p{page}'))&.mushafs&.maximum(:pages_count)) || Script.glyph_pages_count
    font_cdn = "#{ENV['CDN_HOST']}/qul/fonts/"

    if page_based_font
      page_number = params[:page].to_s.delete('^0-9').to_i
      page_number = 1 unless page_number.between?(1, total_pages)

      font_face = font_face.sub(/\Ap\d+/, "p#{page_number}")
      font_url = "#{font_cdn}#{font_base_path}/p#{page_number}#{font_extension}"

      mushaf_version = font_face[/-v(\d+)\z/, 1]
      page_column, line_column, text_column = if mushaf_version == '2'
        [:v2_page, :line_v2, :code_v2]
      else
        [:page_number, :line_number, :code_v1]
      end

      sample_text = Word.unscoped
                      .where(page_column => page_number)
                      .order(:word_index)
                      .pluck(line_column, text_column)
                      .group_by(&:first)
                      .map { |_line, words| words.map(&:last).join(' ') }
                      .join("\n")
    elsif preview_pattern.present?
      page_key = (params[:page].presence || 'p1').to_s
      preview_base = preview_pattern.sub(/p\d+$/, page_key)
      font_url = "#{font_cdn}#{preview_base}#{font_extension}"
    else
      font_url = "#{font_cdn}#{font_base_path}#{font_extension}"
    end

    css_format = { 'woff2' => 'woff2', 'woff' => 'woff', 'otf' => 'opentype' }.fetch(font_format, 'truetype')

    ligatures = resource_content.meta_value('ligatures')
    ligatures = Oj.safe_load(ligatures) if ligatures.present?

    preview_text = params[:text].presence || sample_text

    {
      font_face: font_face,
      font_url: font_url,
      font_format: font_format,
      css_format: css_format,
      sample_text: sample_text,
      preview_text: preview_text,
      ligatures: ligatures,
      page_based_font: page_based_font,
      page_number: page_number,
      total_pages: total_pages
    }
  end

  # Determines which preview partial to render for resource.
  def preview_partial(downloadable = resource)
    content = downloadable.resource_content

    return 'svg_images' if content.image? && content.meta_value('svg-template').present?

    downloadable.resource_type.to_s.tr('-', '_')
  end

  def svg_image_urls(downloadable = resource)
    svg_image_paths(downloadable).map { |path| "#{QulQuranRecord::FONTS_CDN}/#{path}" }
  end

  def svg_image_paths(downloadable = resource)
    content = downloadable.resource_content
    template = content.meta_value('svg-template')
    return [] if template.blank?

    count = content.meta_value('svg-count').to_i
    first = (content.meta_value('svg-start').presence || 1).to_i

    (first...(first + count)).map do |number|
      template.sub(/#+/) { |digits| number.to_s.rjust(digits.length, '0') }
    end
  end

  def load_ayah(fallback_key: '1:1')
    @load_ayah ||= {}

    @load_ayah[fallback_key] ||= begin
      requested = params[:ayah].presence
      ayah = requested && Verse.includes(:chapter).find_by_id_or_key(requested)
      # Fall back to a known ayah when the requested one is missing or invalid,
      # meta tag generation can't work with a nil verse.
      ayah || Verse.includes(:chapter).find_by_id_or_key(fallback_key)
    end
  end

  def verse_number
    if v = load_ayah
      v.verse_number
    end
  end
end
