class WordTranslationsController < CommunityController
  before_action :normalize_page_param, only: %i[index]
  before_action :authenticate_user!, only: [:new, :create]
  # Groups are saved straight to the live translation, not as a draft
  before_action :authorize_access!, only: [:group_info]
  before_action :require_resource, except: [:select_resource]

  def select_resource
  end

  def index
  end

  def show
    @verse = Verse.find(params[:id])
    @riwayah = @presenter.riwayah
  end

  def new
    @verse = @presenter.find_verse(params[:ayah])

    if @verse.blank?
      return redirect_back fallback_location: word_translations_path(@presenter.link_params), alert: 'Verse not found'
    end
    @riwayah = @presenter.riwayah
  end

  def create
    @verse = Verse.find(params[:verse_id])

    unless suggestion_acknowledged?
      return redirect_to new_word_translation_path(@presenter.link_params(ayah: @verse.id)), alert: ACKNOWLEDGEMENT_MISSING
    end

    if @presenter.riwayah
      # A riwayah's glosses are override rows (RiwayahOverride), which drafts
      # cannot hold: only those who can manage the resource write them, directly.
      unless can_manage?(resource)
        return redirect_to word_translation_path(@verse, @presenter.link_params),
                           alert: "Only the resource's editors can change a riwayah's glosses."
      end

      @verse.update_word_translations(wbw_translations_params)
      return redirect_to word_translation_path(@verse, @presenter.link_params), notice: 'The riwayah glosses are saved.'
    end

    WordTranslation.save_suggestions(@verse, resource, wbw_translations_params, current_user)

    redirect_to word_translation_path(@verse, @presenter.link_params),
                notice: "Your suggestion is saved. The word translations are updated once it's approved."
  end

  def group_info
    @word_translation = @presenter.group_word_translation(params[:word_id])
    @verse = @word_translation.word&.verse

    if request.post?
      if @word_translation.create_or_update_group_translation(group_translation_params)
        flash[:notice] = 'Group info updated'
        render 'update_group_info'
      else
        render_turbo_validations(@word_translation, {action: :update})
      end
    end
  end

  protected

  def group_translation_params
    params
      .require(:word_translation)
      .permit(
        :word_range_from,
        :word_range_to,
        :group_word_id,
        :group_text
      )
  end

  def wbw_translations_params
    params.require(:verse).permit word_translations_attributes: [
      :id,
      :word_id,
      :language_id,
      :resource_content_id,
      :riwayah_id,
      :text,
      :group_text,
      :group_word_id
    ]
  end

  def resource
    @resource ||= @presenter.resource
  end

  def require_resource
    if resource.blank?
      redirect_to select_resource_word_translations_path and return
    end
  end

  def language
    @language ||= resource&.language || super
  end

  alias current_language language

  def load_resource_access
    @access = can_manage?(resource)
  end

  def init_presenter
    @presenter = WordTranslationsPresenter.new(self)
  end
end
