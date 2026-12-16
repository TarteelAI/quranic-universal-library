# frozen_string_literal: true

require 'active_admin/menu_search_layout'

ActiveAdmin::Views::Header.prepend(ActiveAdmin::MenuSearchHeaderOverride)
ActiveAdmin::Views::Pages::Base.prepend(ActiveAdmin::MenuSearchPageOverride)
