import { Controller } from "@hotwired/stimulus"

// The draft translations import form (app/views/admin/_import_draft_translations.html.erb):
// shows the fields of the chosen target, and fills the new translation's fields from the
// resource the chosen file describes.
export default class extends Controller {
  static targets = ["summary", "existing", "new", "name", "language", "author", "description", "licence"]

  toggle() {
    const isNew = this.element.querySelector("input[name=target]:checked")?.value === "new"
    this.existingTarget.hidden = isNew
    this.newTarget.hidden = !isNew
    this.nameTarget.required = isNew
    this.languageTarget.required = isNew
  }

  read(event) {
    const file = event.target.files[0]
    if (!file) return

    file.text().then((text) => {
      let data
      try { data = JSON.parse(text) } catch { return this.summary("This file is not valid JSON.") }
      if (!Array.isArray(data.translations)) return this.summary("This file is not a draft translations export.")

      const withNotes = data.translations.filter((row) => (row.foot_notes || []).length > 0).length
      const resource = data.resource
      this.summary(`${data.translations.length} drafts, ${withNotes} with footnotes` +
        (resource ? `, from ${resource.name} (${resource.language?.name || "no language"}).` : "."))
      if (!resource) return

      if (!this.nameTarget.value) this.nameTarget.value = resource.name || ""
      if (!this.authorTarget.value) this.authorTarget.value = resource.author || ""
      if (!this.descriptionTarget.value) this.descriptionTarget.value = resource.description || ""
      this.choose(this.languageTarget, (o) => o.dataset.iso && o.dataset.iso === resource.language?.iso_code)
      this.choose(this.licenceTarget, (o) => o.text === resource.licence)
    })
  }

  choose(select, match) {
    if (select.value) return
    const option = [...select.options].find(match)
    if (option) select.value = option.value
  }

  summary(text) {
    this.summaryTarget.textContent = text
  }
}
