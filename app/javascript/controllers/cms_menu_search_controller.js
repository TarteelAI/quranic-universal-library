import { Controller } from '@hotwired/stimulus';
import {
  extractMenuItems,
  extractSections,
  highlightRanges,
  loadRecentHrefs,
  matchMenuItems,
  recordRecentHref,
  safeLocalStorage,
} from '../active_admin/menu_search';

const SEARCH_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';

const CLEAR_ICON_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

function isApplePlatform() {
  const platform = navigator.platform || navigator.userAgent || '';
  return /Mac|iPhone|iPad|iPod/i.test(platform);
}

// True when the event is `letter` (lowercase a–z) pressed with or without modifiers.
// Chrome's autofill sends keydown events with no `key`, so never assume it is a string.
// On a non-Latin layout `key` is that layout's letter (⌘+л on Russian), so fall back to
// the physical key there; Latin layouts such as Dvorak keep matching by `key`.
function isLetterKey(event, letter) {
  const key = typeof event.key === 'string' ? event.key.toLowerCase() : '';
  if (key === letter) return true;
  return !/^[a-z]$/.test(key) && event.code === `Key${letter.toUpperCase()}`;
}

function appendHighlightedText(container, text, query) {
  const ranges = highlightRanges(text, query);
  if (ranges.length === 0) {
    container.appendChild(document.createTextNode(text));
    return;
  }

  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) {
      container.appendChild(document.createTextNode(text.slice(cursor, start)));
    }
    const mark = document.createElement('mark');
    mark.className = 'cms-menu-search__mark';
    mark.textContent = text.slice(start, end);
    container.appendChild(mark);
    cursor = end;
  }

  if (cursor < text.length) {
    container.appendChild(document.createTextNode(text.slice(cursor)));
  }
}

export default class extends Controller {
  connect() {
    this.isOpen = false;
    this.query = '';
    this.selectedSection = 'All';
    this.activeIndex = 0;
    this.visibleItems = [];
    this.returnFocusEl = null;
    this.apple = isApplePlatform();

    this.items = this.readMenuItems();
    this.sections = extractSections(this.items);

    this.buildDialog();
    this.updateShortcutLabels();

    this.onGlobalKeyDown = this.handleGlobalKeyDown.bind(this);
    this.onTriggerClick = this.handleTriggerClick.bind(this);

    window.addEventListener('keydown', this.onGlobalKeyDown);
    document.addEventListener('click', this.onTriggerClick);
  }

  disconnect() {
    window.removeEventListener('keydown', this.onGlobalKeyDown);
    document.removeEventListener('click', this.onTriggerClick);
    document.body.classList.remove('cms-menu-search-open');
    if (this.overlayEl && this.overlayEl.parentNode) {
      this.overlayEl.parentNode.removeChild(this.overlayEl);
    }
    this.overlayEl = null;
  }

  readMenuItems() {
    const tabsEl = document.querySelector('#header ul#tabs');
    return extractMenuItems(tabsEl, window.location.pathname);
  }

  updateShortcutLabels() {
    const shortcutText = this.apple ? '⌘K' : 'Ctrl K';
    document.querySelectorAll('[data-cms-menu-search-shortcut]').forEach((el) => {
      el.textContent = shortcutText;
    });
  }

  buildDialog() {
    this.element.textContent = '';

    const overlay = document.createElement('div');
    overlay.className = 'cms-menu-search-overlay';
    overlay.hidden = true;
    overlay.addEventListener('mousedown', (event) => {
      if (event.target === overlay) this.close();
    });

    const dialog = document.createElement('div');
    dialog.className = 'cms-menu-search-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Search CMS menus');

    // Top search bar
    const header = document.createElement('div');
    header.className = 'cms-menu-search__header';

    const icon = document.createElement('span');
    icon.className = 'cms-menu-search__icon';
    icon.innerHTML = SEARCH_ICON_SVG;

    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'cms-menu-search__input';
    input.placeholder = 'Search CMS menus, resources, or paths…';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('role', 'combobox');
    input.setAttribute('aria-label', 'Search CMS menus');
    input.setAttribute('aria-expanded', 'true');
    input.setAttribute('aria-autocomplete', 'list');
    input.setAttribute('aria-controls', 'cms-menu-search-listbox');
    input.addEventListener('input', () => {
      this.query = input.value;
      this.activeIndex = 0;
      this.render();
    });
    input.addEventListener('keydown', (event) => this.handleInputKeyDown(event));

    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.className = 'cms-menu-search__clear';
    clearBtn.setAttribute('aria-label', 'Clear search');
    clearBtn.hidden = true;
    clearBtn.innerHTML = CLEAR_ICON_SVG;
    clearBtn.addEventListener('click', () => {
      this.query = '';
      this.inputEl.value = '';
      this.activeIndex = 0;
      this.render();
      this.inputEl.focus();
    });

    const escBtn = document.createElement('button');
    escBtn.type = 'button';
    escBtn.className = 'cms-menu-search__esc';
    escBtn.setAttribute('aria-label', 'Close menu search');
    escBtn.textContent = 'Esc';
    escBtn.addEventListener('click', () => this.close());

    header.append(icon, input, clearBtn, escBtn);

    // Parent menu filter bar
    const filters = document.createElement('div');
    filters.className = 'cms-menu-search__filters';
    filters.setAttribute('role', 'tablist');
    filters.setAttribute('aria-label', 'Filter by parent menu');

    // Results area
    const body = document.createElement('div');
    body.className = 'cms-menu-search__body';

    const list = document.createElement('div');
    list.id = 'cms-menu-search-listbox';
    list.className = 'cms-menu-search__list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'CMS menu items');
    body.appendChild(list);

    // Footer with hints and counts
    const footer = document.createElement('div');
    footer.className = 'cms-menu-search__footer';

    const countEl = document.createElement('span');
    countEl.className = 'cms-menu-search__count';

    const hints = document.createElement('div');
    hints.className = 'cms-menu-search__hints';
    const newTabKey = this.apple ? '⌘↵' : 'Ctrl+↵';
    hints.append(
      this.buildHint('↑↓', 'move'),
      this.buildHint('↵', 'open'),
      this.buildHint(newTabKey, 'new tab'),
      this.buildHint(this.apple ? '⌘K' : 'Ctrl K', 'toggle')
    );

    footer.append(countEl, hints);

    dialog.append(header, filters, body, footer);
    overlay.appendChild(dialog);
    this.element.appendChild(overlay);

    this.overlayEl = overlay;
    this.inputEl = input;
    this.clearBtnEl = clearBtn;
    this.filtersEl = filters;
    this.listEl = list;
    this.countEl = countEl;
  }

  buildHint(keyText, labelText) {
    const span = document.createElement('span');
    span.className = 'cms-menu-search__hint';
    const kbd = document.createElement('kbd');
    kbd.textContent = keyText;
    span.append(kbd, document.createTextNode(` ${labelText}`));
    return span;
  }

  handleTriggerClick(event) {
    const trigger = event.target.closest('[data-cms-menu-search-trigger]');
    if (!trigger) return;
    event.preventDefault();
    this.open();
  }

  handleGlobalKeyDown(event) {
    if (isLetterKey(event, 'k') && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey) {
      event.preventDefault();
      if (this.isOpen) {
        this.close();
      } else {
        this.open();
      }
      return;
    }

    if (this.isOpen && event.key === 'Escape') {
      event.preventDefault();
      this.close();
    }
  }

  handleInputKeyDown(event) {
    if (event.isComposing) return;

    const isDown = event.key === 'ArrowDown' || (event.ctrlKey && isLetterKey(event, 'n'));
    const isUp = event.key === 'ArrowUp' || (event.ctrlKey && isLetterKey(event, 'p'));

    if (isDown || isUp) {
      if (this.visibleItems.length === 0) return;
      event.preventDefault();
      const step = isDown ? 1 : -1;
      const nextIndex = (this.activeIndex + step + this.visibleItems.length) % this.visibleItems.length;
      this.setActiveIndex(nextIndex, true);
      return;
    }

    if (event.key === 'Enter') {
      if (this.visibleItems.length === 0) return;
      event.preventDefault();
      const targetItem = this.visibleItems[this.activeIndex] || this.visibleItems[0];
      if (!targetItem) return;
      const openInNewTab = event.metaKey || event.ctrlKey;
      this.navigateTo(targetItem, openInNewTab);
    }
  }

  open() {
    if (this.isOpen) return;

    const focused = document.activeElement;
    this.returnFocusEl = focused instanceof HTMLElement && focused !== document.body ? focused : null;

    if (this.items.length === 0) {
      this.items = this.readMenuItems();
      this.sections = extractSections(this.items);
    }

    this.isOpen = true;
    this.query = '';
    this.selectedSection = 'All';
    this.activeIndex = 0;
    this.inputEl.value = '';
    this.overlayEl.hidden = false;
    document.body.classList.add('cms-menu-search-open');

    this.render();
    requestAnimationFrame(() => {
      if (this.inputEl) {
        this.inputEl.focus();
        this.inputEl.select();
      }
    });
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.overlayEl.hidden = true;
    document.body.classList.remove('cms-menu-search-open');

    const target = this.returnFocusEl;
    this.returnFocusEl = null;
    if (target && target.isConnected) {
      target.focus();
    }
  }

  navigateTo(item, openInNewTab = false) {
    recordRecentHref(safeLocalStorage(), item.href);
    this.close();
    if (openInNewTab) {
      window.open(item.href, '_blank', 'noopener');
    } else if (window.Turbo && typeof window.Turbo.visit === 'function') {
      // Same as clicking the row, which Turbo Drive intercepts. Turbo itself does a full
      // load for a URL outside the app.
      window.Turbo.visit(item.href);
    } else {
      window.location.assign(item.href);
    }
  }

  getRecentItems() {
    const recentHrefs = loadRecentHrefs(safeLocalStorage());
    if (recentHrefs.length === 0) return [];
    const byHref = new Map(this.items.map((item) => [item.href, item]));
    return recentHrefs.map((href) => byHref.get(href)).filter(Boolean);
  }

  render() {
    const trimmedQuery = this.query.trim();
    this.clearBtnEl.hidden = trimmedQuery.length === 0;

    // Compute counts per menu section for the current query so users can see
    // at a glance which menus contain matches.
    const allQueryMatches = matchMenuItems(this.items, trimmedQuery, 'All');
    const sectionMatchCounts = new Map();
    for (const match of allQueryMatches) {
      const sec = match.item.section;
      sectionMatchCounts.set(sec, (sectionMatchCounts.get(sec) || 0) + 1);
    }

    this.renderFilters(trimmedQuery, allQueryMatches.length, sectionMatchCounts);

    const matches =
      this.selectedSection === 'All'
        ? allQueryMatches
        : matchMenuItems(this.items, trimmedQuery, this.selectedSection);

    this.visibleItems = [];
    this.listEl.textContent = '';

    if (matches.length === 0) {
      this.renderEmptyState(trimmedQuery);
      this.countEl.textContent = '0 menu items';
      this.inputEl.removeAttribute('aria-activedescendant');
      return;
    }

    if (!trimmedQuery && this.selectedSection === 'All') {
      this.renderBrowseMode(matches);
    } else if (!trimmedQuery) {
      this.renderGroup(this.selectedSection, matches.map((m) => m.item), { showParentBadge: false });
    } else {
      this.renderSearchMode(matches, trimmedQuery);
    }

    if (this.activeIndex >= this.visibleItems.length) {
      this.activeIndex = 0;
    }
    this.setActiveIndex(this.activeIndex, false);

    const total = matches.length;
    if (trimmedQuery) {
      this.countEl.textContent = `${total} ${total === 1 ? 'match' : 'matches'}`;
    } else if (this.selectedSection !== 'All') {
      this.countEl.textContent = `${total} ${total === 1 ? 'item' : 'items'} in ${this.selectedSection}`;
    } else {
      this.countEl.textContent = `${total} menu items across ${this.sections.length} menus`;
    }
  }

  renderFilters(trimmedQuery, totalCount, sectionMatchCounts) {
    this.filtersEl.textContent = '';
    if (this.sections.length <= 1) {
      this.filtersEl.hidden = true;
      return;
    }
    this.filtersEl.hidden = false;

    this.filtersEl.appendChild(this.buildFilterPill('All', totalCount));

    for (const section of this.sections) {
      const count = trimmedQuery ? sectionMatchCounts.get(section.name) || 0 : section.count;
      // While searching, show only menus that have matches (plus any currently selected filter)
      // so it's immediately obvious which menus contain matching items.
      if (trimmedQuery && count === 0 && this.selectedSection !== section.name) continue;
      this.filtersEl.appendChild(this.buildFilterPill(section.name, count));
    }
  }

  buildFilterPill(name, count) {
    const active = this.selectedSection === name;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = active
      ? 'cms-menu-search__pill cms-menu-search__pill--active'
      : 'cms-menu-search__pill';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(active));

    const label = document.createElement('span');
    label.textContent = name;

    const badge = document.createElement('span');
    badge.className = 'cms-menu-search__pill-count';
    badge.textContent = String(count);

    btn.append(label, badge);
    btn.addEventListener('click', () => {
      this.selectedSection = active && name !== 'All' ? 'All' : name;
      this.activeIndex = 0;
      this.render();
      this.inputEl.focus();
    });
    return btn;
  }

  renderBrowseMode(matches) {
    const recent = this.getRecentItems();
    if (recent.length > 0) {
      this.renderGroup('Recent', recent, { showParentBadge: true });
    }

    const grouped = new Map();
    for (const { item } of matches) {
      if (!grouped.has(item.section)) grouped.set(item.section, []);
      grouped.get(item.section).push(item);
    }

    for (const [sectionName, sectionItems] of grouped.entries()) {
      this.renderGroup(sectionName, sectionItems, { showParentBadge: false });
    }
  }

  renderSearchMode(matches, query) {
    const groupEl = document.createElement('div');
    groupEl.className = 'cms-menu-search__group';
    groupEl.setAttribute('role', 'group');
    groupEl.setAttribute('aria-label', 'Matching menu items');

    for (const { item } of matches) {
      groupEl.appendChild(this.buildOptionRow(item, { query, showParentBadge: true }));
    }

    this.listEl.appendChild(groupEl);
  }

  renderGroup(heading, items, { showParentBadge }) {
    const groupEl = document.createElement('div');
    groupEl.className = 'cms-menu-search__group';
    groupEl.setAttribute('role', 'group');
    groupEl.setAttribute('aria-label', heading);

    const headerEl = document.createElement('div');
    headerEl.className = 'cms-menu-search__group-header';

    const titleEl = document.createElement('span');
    titleEl.textContent = heading;

    const countEl = document.createElement('span');
    countEl.className = 'cms-menu-search__group-count';
    countEl.textContent = String(items.length);

    headerEl.append(titleEl, countEl);
    groupEl.appendChild(headerEl);

    for (const item of items) {
      groupEl.appendChild(this.buildOptionRow(item, { query: '', showParentBadge }));
    }

    this.listEl.appendChild(groupEl);
  }

  buildOptionRow(item, { query, showParentBadge }) {
    const index = this.visibleItems.length;
    this.visibleItems.push(item);

    const row = document.createElement('a');
    row.href = item.href;
    row.id = `cms-menu-search-opt-${index}`;
    row.className = 'cms-menu-search__item';
    row.dataset.index = String(index);
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');

    const main = document.createElement('span');
    main.className = 'cms-menu-search__item-main';

    if (showParentBadge) {
      const menuBadge = document.createElement('span');
      menuBadge.className = 'cms-menu-search__menu-badge';
      const parentLabel = item.parentPath || item.section;
      appendHighlightedText(menuBadge, parentLabel, query);
      main.appendChild(menuBadge);
    } else if (item.parents.length > 1) {
      const subBadge = document.createElement('span');
      subBadge.className = 'cms-menu-search__menu-badge';
      subBadge.textContent = item.parents.slice(1).join(' › ');
      main.appendChild(subBadge);
    }

    const title = document.createElement('span');
    title.className = 'cms-menu-search__item-label';
    appendHighlightedText(title, item.label, query);
    main.appendChild(title);

    if (item.current) {
      const currentBadge = document.createElement('span');
      currentBadge.className = 'cms-menu-search__current-badge';
      currentBadge.textContent = 'Current';
      main.appendChild(currentBadge);
    }

    const meta = document.createElement('span');
    meta.className = 'cms-menu-search__item-meta';

    const pathEl = document.createElement('span');
    pathEl.className = 'cms-menu-search__item-path';
    pathEl.textContent = item.urlPath;

    const arrowEl = document.createElement('span');
    arrowEl.className = 'cms-menu-search__item-enter';
    arrowEl.setAttribute('aria-hidden', 'true');
    arrowEl.textContent = '↵';

    meta.append(pathEl, arrowEl);
    row.append(main, meta);

    row.addEventListener('mousemove', () => {
      if (this.activeIndex !== index) {
        this.setActiveIndex(index, false);
      }
    });

    row.addEventListener('click', (event) => {
      recordRecentHref(safeLocalStorage(), item.href);
      // Let modified clicks (Cmd/Ctrl/Shift/middle click) use native browser tab opening.
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
        this.close();
        return;
      }
      this.close();
    });

    return row;
  }

  renderEmptyState(trimmedQuery) {
    const empty = document.createElement('div');
    empty.className = 'cms-menu-search__empty';
    empty.setAttribute('role', 'status');

    const message = document.createElement('p');
    if (trimmedQuery && this.selectedSection !== 'All') {
      message.textContent = `No menu items match “${trimmedQuery}” in ${this.selectedSection}.`;
    } else if (trimmedQuery) {
      message.textContent = `No CMS menu items match “${trimmedQuery}”.`;
    } else {
      message.textContent = 'No CMS menu items available.';
    }
    empty.appendChild(message);

    if (trimmedQuery || this.selectedSection !== 'All') {
      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.className = 'cms-menu-search__reset';
      resetBtn.textContent =
        this.selectedSection !== 'All' && trimmedQuery
          ? `Search across all menus for “${trimmedQuery}”`
          : 'Clear search';
      resetBtn.addEventListener('click', () => {
        if (this.selectedSection !== 'All' && trimmedQuery) {
          this.selectedSection = 'All';
        } else {
          this.query = '';
          this.selectedSection = 'All';
          this.inputEl.value = '';
        }
        this.activeIndex = 0;
        this.render();
        this.inputEl.focus();
      });
      empty.appendChild(resetBtn);
    }

    this.listEl.appendChild(empty);
  }

  setActiveIndex(index, shouldScroll) {
    this.activeIndex = index;
    const rows = this.listEl.querySelectorAll('.cms-menu-search__item');
    rows.forEach((row) => {
      const isSelected = Number(row.dataset.index) === index;
      row.classList.toggle('cms-menu-search__item--active', isSelected);
      row.setAttribute('aria-selected', String(isSelected));
      if (isSelected) {
        this.inputEl.setAttribute('aria-activedescendant', row.id);
        if (shouldScroll && typeof row.scrollIntoView === 'function') {
          row.scrollIntoView({ block: 'nearest' });
        }
      }
    });
  }
}
