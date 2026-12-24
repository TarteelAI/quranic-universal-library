class TranslationsController < CommunityController
  before_action :normalize_page_param, only: %i[index]
  before_action :load_resource_access
  before_action :authenticate_user!, only: %i[edit update override remove_override]
  # a riwayah's override is written directly, so only the resource's editors (P6.5)
  before_action :authorize_access!, only: %i[override remove_override]
  before_action :ensure_translation, only: %i[show edit update]

  def show
  end

  def edit
  end

  def update
    suggestion = @presenter.suggestion.assign(suggestion_params)

    if suggestion_acknowledged? && suggestion.save(current_user)
      redirect_to translation_path(@presenter.translation.verse_id, resource_id: @resource.id),
                  notice: "Your suggestion is saved. The translation is updated once it's approved."
    else
      render :edit, status: :unprocessable_entity
    end
  end

  # P6.5: the riwayah's override of this verse's translation. The override
  # row copies the shared row's language and verse columns and carries the
  # text as that riwayah reads it; footnotes stay on the shared row.
  def override
    riwayah = Riwayah.find_by!(slug: params[:riwayah])
    shared = Translation.shared.where(resource_content_id: @resource.id).find_by!(verse_id: params[:id])
    text = params[:text].to_s.strip
    return redirect_to(translation_path(shared.verse_id, @presenter.link_params), alert: 'Override text is empty') if text.blank?

    row = Translation.find_or_initialize_by(resource_content_id: @resource.id, verse_id: shared.verse_id, riwayah_id: riwayah.id)
    row.assign_attributes(shared.attributes.slice(*Translation::OVERRIDE_COPIED_COLUMNS))
    row.text = text
    row.save!
    redirect_to translation_path(shared.verse_id, @presenter.link_params), notice: "#{riwayah.name} override saved for #{shared.verse_key}"
  end

  def remove_override
    riwayah = Riwayah.find_by!(slug: params[:riwayah])
    Translation.overrides_for(riwayah).where(resource_content_id: @resource.id, verse_id: params[:id]).destroy_all
    redirect_to translation_path(params[:id], @presenter.link_params), notice: "#{riwayah.name} override removed"
  end

  def index
  end

  protected

  def ensure_translation
    if @presenter.translation.blank?
      redirect_to translations_path(resource_id: @resource.id), alert: "Sorry translation not found for this ayah."
    end
  end

  def suggestion_params
    params.require(:suggestion).permit(:text, :comment, footnotes: %i[foot_note_id text])
  end

  def find_resource
    return @resource if @resource
    params[:resource_id] ||= 131
    @resource = ResourceContent.find(params[:resource_id])
    @presenter.set_resource(@resource)
  end

  def load_resource_access
    @access = can_manage?(find_resource)
  end

  def init_presenter
    @presenter = TranslationPresenter.new(self)
  end
end
