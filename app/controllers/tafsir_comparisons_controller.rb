# frozen_string_literal: true

# Two tafsirs of the same ayahs side by side, in the tafsir proofreading tool.
# The tafsir being read is on the left, the one picked in the popup on the right.
class TafsirComparisonsController < TafsirsController
  # The popup that asks which tafsir to compare with
  def options
    @tafisr = find_tafsir(@resource)
    @tafsir_list = ResourceContent.tafsirs.where.not(id: @resource.id).order(:language_name, :name)

    render layout: false
  end

  def show
    @tafisr = find_tafsir(@resource)
    @compare_resource = ResourceContent.tafsirs.where.not(id: @resource.id).find_by(id: params[:compare_id])

    # Nothing to compare: the ayah has no tafsir here, or no second tafsir is picked
    if @tafisr.nil? || @compare_resource.nil?
      return redirect_to(tafsir_path(params[:id], resource_id: @resource.id, verse_key: params[:verse_key]))
    end

    @compare_tafsirs = overlapping_tafsirs(@compare_resource, @tafisr)
  end

  private

  # The other tafsir can group ayahs differently, so several of its entries
  # can explain the ayahs of this one
  def overlapping_tafsirs(resource, tafsir)
    Tafsir
      .where(resource_content_id: resource.id, archived: false)
      .where('start_verse_id <= ? AND end_verse_id >= ?', tafsir.end_verse_id, tafsir.start_verse_id)
      .order(:start_verse_id)
  end
end
