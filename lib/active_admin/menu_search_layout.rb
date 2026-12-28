# frozen_string_literal: true

module ActiveAdmin
  module MenuSearchLayout
    module HeaderOverride
      SEARCH_ICON_SVG = <<~SVG.squish
        <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"
             stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
      SVG

      def utility_navigation(*args, **kwargs, &)
        build_cms_menu_search_trigger
        super
      end

      private

      def build_cms_menu_search_trigger
        div class: 'header-item cms-menu-search-header' do
          button type: 'button',
                 id: 'cms-menu-search-trigger',
                 class: 'cms-menu-search-trigger',
                 'aria-label': 'Search CMS menus',
                 'aria-haspopup': 'dialog',
                 'data-cms-menu-search-trigger': 'true' do
            span class: 'cms-menu-search-trigger__icon', 'aria-hidden': 'true' do
              text_node SEARCH_ICON_SVG.html_safe # rubocop:disable Rails/OutputSafety
            end
            span 'Search menus', class: 'cms-menu-search-trigger__label'
            kbd "\u2318K", class: 'cms-menu-search-trigger__kbd', 'data-cms-menu-search-shortcut': 'true'
          end
        end
      end
    end

    module PageOverride
      def build_page
        super
        body_element = children.find { |child| child.tag_name == 'body' }
        return unless body_element

        within body_element do
          div id: 'cms-menu-search', 'data-controller': 'cms-menu-search'
        end
      end
    end
  end
end
