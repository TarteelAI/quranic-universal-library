import { Application } from '@hotwired/stimulus';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CmsMenuSearchController from '../controllers/cms_menu_search_controller';
import {
  extractMenuItems,
  extractSections,
  highlightRanges,
  loadRecentHrefs,
  matchMenuItems,
  recordRecentHref,
  TOP_LEVEL_SECTION,
} from './menu_search';

const SAMPLE_HEADER_HTML = `
  <div id="header">
    <h1><a href="/cms">Tarteel QUL</a></h1>
    <ul id="tabs" class="header-item tabs">
      <li id="dashboard"><a href="/cms">Dashboard</a></li>
      <li id="content" class="has_nested">
        <a href="#">Content</a>
        <ul>
          <li id="resource_contents" class="current"><a href="/cms/resource_contents">Resource Contents</a></li>
          <li id="translations"><a href="/cms/translations">Translations</a></li>
          <li id="versions"><a href="/cms/content_changes">Versions</a></li>
        </ul>
      </li>
      <li id="drafts" class="has_nested">
        <a href="#">Drafts</a>
        <ul>
          <li id="draft_translations"><a href="/cms/draft_translations">Draft Translations</a></li>
          <li id="draft_roots"><a href="/cms/draft_roots">Draft Roots</a></li>
        </ul>
      </li>
      <li id="quran" class="has_nested">
        <span>Quran</span>
        <ul>
          <li id="words"><a href="/cms/words">Words</a></li>
          <li id="mushaf_words"><a href="/cms/mushaf_words">Mushaf Words</a></li>
          <li id="nested_group" class="has_nested">
            <a href="#">Layouts</a>
            <ul>
              <li id="mushaf_pages"><a href="/cms/mushaf_pages">Mushaf Pages</a></li>
            </ul>
          </li>
        </ul>
      </li>
      <li id="settings" class="has_nested">
        <a href="#">Settings</a>
        <ul>
          <li id="apps_directory"><a href="/cms/apps">Apps directory</a></li>
          <li id="resource_requests"><a href="/cms/resource_requests">Resource requests</a></li>
        </ul>
      </li>
    </ul>
    <div class="header-item cms-menu-search-header">
      <button type="button" id="cms-menu-search-trigger" data-cms-menu-search-trigger="true">
        <span>Search menus</span>
        <kbd data-cms-menu-search-shortcut="true">⌘K</kbd>
      </button>
    </div>
    <ul id="utility_nav" class="header-item tabs">
      <li id="logout"><a href="/users/sign_out">Logout</a></li>
    </ul>
  </div>
  <div id="cms-menu-search" data-controller="cms-menu-search"></div>
`;

describe('CMS menu search helpers', () => {
  let tabsEl;
  let items;

  beforeEach(() => {
    document.body.innerHTML = SAMPLE_HEADER_HTML;
    tabsEl = document.querySelector('#header ul#tabs');
    items = extractMenuItems(tabsEl, '/cms/resource_contents');
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('extracts navigable items across nested menus while skipping placeholder parents', () => {
    expect(items.map((item) => item.label)).toEqual([
      'Dashboard',
      'Resource Contents',
      'Translations',
      'Versions',
      'Draft Translations',
      'Draft Roots',
      'Words',
      'Mushaf Words',
      'Mushaf Pages',
      'Apps directory',
      'Resource requests',
    ]);

    const dashboard = items.find((i) => i.label === 'Dashboard');
    expect(dashboard.section).toBe(TOP_LEVEL_SECTION);
    expect(dashboard.parents).toEqual([]);

    const resourceContents = items.find((i) => i.label === 'Resource Contents');
    expect(resourceContents.section).toBe('Content');
    expect(resourceContents.parentPath).toBe('Content');
    expect(resourceContents.current).toBe(true);

    const mushafPages = items.find((i) => i.label === 'Mushaf Pages');
    expect(mushafPages.section).toBe('Quran');
    expect(mushafPages.parents).toEqual(['Quran', 'Layouts']);
    expect(mushafPages.parentPath).toBe('Quran › Layouts');
  });

  it('extracts menu sections in header order with counts', () => {
    expect(extractSections(items)).toEqual([
      { name: TOP_LEVEL_SECTION, count: 1 },
      { name: 'Content', count: 3 },
      { name: 'Drafts', count: 2 },
      { name: 'Quran', count: 3 },
      { name: 'Settings', count: 2 },
    ]);
  });

  it('ranks exact and prefix label matches ahead of looser matches', () => {
    const matches = matchMenuItems(items, 'translations');
    expect(matches.map((m) => m.item.label)).toEqual(['Translations', 'Draft Translations']);
  });

  it('supports searching by parent menu name and cross-field multi-word queries', () => {
    const settingsItems = matchMenuItems(items, 'settings');
    expect(settingsItems.map((m) => m.item.label)).toEqual(['Apps directory', 'Resource requests']);

    const draftTrans = matchMenuItems(items, 'drafts trans');
    expect(draftTrans.map((m) => m.item.label)).toEqual(['Draft Translations']);

    const quranLayouts = matchMenuItems(items, 'layouts page');
    expect(quranLayouts.map((m) => m.item.label)).toEqual(['Mushaf Pages']);
  });

  it('matches items by URL path slug as well as label', () => {
    const matches = matchMenuItems(items, 'content_changes');
    expect(matches.map((m) => m.item.label)).toEqual(['Versions']);
  });

  it('supports section filtering combined with search query', () => {
    const onlyDrafts = matchMenuItems(items, 'trans', 'Drafts');
    expect(onlyDrafts.map((m) => m.item.label)).toEqual(['Draft Translations']);
  });

  it('computes merged highlight ranges for matching tokens', () => {
    expect(highlightRanges('Resource Contents', 'res con')).toEqual([
      [0, 3],
      [9, 12],
    ]);
    expect(highlightRanges('Draft Translations', 'draft trans')).toEqual([
      [0, 5],
      [6, 11],
    ]);
  });

  it('persists and deduplicates recent hrefs safely', () => {
    window.localStorage.clear();
    recordRecentHref(window.localStorage, '/cms/words');
    recordRecentHref(window.localStorage, '/cms/apps');
    recordRecentHref(window.localStorage, '/cms/words');

    expect(loadRecentHrefs(window.localStorage)).toEqual(['/cms/words', '/cms/apps']);

    window.localStorage.setItem('qul_cms_recent_menus_v1', 'not-valid-json');
    expect(loadRecentHrefs(window.localStorage)).toEqual([]);
  });
});

describe('CmsMenuSearchController', () => {
  let application;

  beforeEach(async () => {
    window.localStorage.clear();
    document.body.className = '';
    document.body.innerHTML = SAMPLE_HEADER_HTML;

    application = Application.start();
    application.register('cms-menu-search', CmsMenuSearchController);
    await Promise.resolve();
  });

  afterEach(() => {
    application.stop();
    document.body.innerHTML = '';
    document.body.className = '';
  });

  it('opens on Cmd+K / Ctrl+K, filters menus, shows parent badges, and closes on Escape', () => {
    const overlay = document.querySelector('.cms-menu-search-overlay');
    expect(overlay.hidden).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true }));
    expect(overlay.hidden).toBe(false);
    expect(document.body.classList.contains('cms-menu-search-open')).toBe(true);

    const input = document.querySelector('.cms-menu-search__input');
    input.value = 'resource';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    const rows = Array.from(document.querySelectorAll('.cms-menu-search__item'));
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('.cms-menu-search__menu-badge').textContent).toBe('Content');
    expect(rows[0].querySelector('.cms-menu-search__item-label').textContent).toBe('Resource Contents');
    expect(rows[1].querySelector('.cms-menu-search__menu-badge').textContent).toBe('Settings');
    expect(rows[1].querySelector('.cms-menu-search__item-label').textContent).toBe('Resource requests');

    // Filter pills show only matching menus during search: All (2), Content (1), Settings (1)
    const pills = Array.from(document.querySelectorAll('.cms-menu-search__pill')).map((p) => p.textContent);
    expect(pills).toEqual(['All2', 'Content1', 'Settings1']);

    // Clicking the Settings pill narrows down to Settings only
    document.querySelectorAll('.cms-menu-search__pill')[2].click();
    const filteredRows = Array.from(document.querySelectorAll('.cms-menu-search__item'));
    expect(filteredRows.length).toBe(1);
    expect(filteredRows[0].querySelector('.cms-menu-search__item-label').textContent).toBe('Resource requests');

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(overlay.hidden).toBe(true);
    expect(document.body.classList.contains('cms-menu-search-open')).toBe(false);
  });

  it('opens on trigger button click and navigates with keyboard arrows and Cmd+Enter', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    document.querySelector('#cms-menu-search-trigger').click();
    const overlay = document.querySelector('.cms-menu-search-overlay');
    expect(overlay.hidden).toBe(false);

    const input = document.querySelector('.cms-menu-search__input');
    input.value = 'translations';
    input.dispatchEvent(new Event('input', { bubbles: true }));

    // Initially index 0 ("Translations") is active; ArrowDown moves to index 1 ("Draft Translations")
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    const activeRow = document.querySelector('.cms-menu-search__item--active');
    expect(activeRow.getAttribute('href')).toBe('/cms/draft_translations');
    expect(input.getAttribute('aria-activedescendant')).toBe(activeRow.id);

    // Cmd+Enter opens in a new tab and records in recent history
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true }));
    expect(openSpy).toHaveBeenCalledWith('/cms/draft_translations', '_blank', 'noopener');
    expect(overlay.hidden).toBe(true);
    expect(loadRecentHrefs(window.localStorage)).toEqual(['/cms/draft_translations']);

    openSpy.mockRestore();
  });

  it('navigates with Turbo on a plain Enter', () => {
    const visit = vi.fn();
    window.Turbo = { visit };
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }));
      const input = document.querySelector('.cms-menu-search__input');
      input.value = 'mushaf words';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(visit).toHaveBeenCalledWith('/cms/mushaf_words');
      expect(document.querySelector('.cms-menu-search-overlay').hidden).toBe(true);
    } finally {
      delete window.Turbo;
    }
  });

  it('ignores keydown events without a key, as Chrome autofill sends them', () => {
    const errors = [];
    const onError = (event) => errors.push(event.error);
    window.addEventListener('error', onError);
    try {
      window.dispatchEvent(new Event('keydown'));
      document.querySelector('#cms-menu-search-trigger').click();
      document.querySelector('.cms-menu-search__input').dispatchEvent(new Event('keydown', { bubbles: true }));
    } finally {
      window.removeEventListener('error', onError);
    }

    expect(errors).toEqual([]);
    expect(document.querySelector('.cms-menu-search-overlay').hidden).toBe(false);
  });

  it('opens on the physical K key under a non-Latin layout', () => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'л', code: 'KeyK', metaKey: true }));
    expect(document.querySelector('.cms-menu-search-overlay').hidden).toBe(false);
  });

  it('keeps working when the browser blocks localStorage', () => {
    const getter = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    });
    const visit = vi.fn();
    window.Turbo = { visit };
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }));
      expect(document.querySelectorAll('.cms-menu-search__item').length).toBeGreaterThan(0);

      const input = document.querySelector('.cms-menu-search__input');
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(visit).toHaveBeenCalledWith('/cms');
    } finally {
      getter.mockRestore();
      delete window.Turbo;
    }
  });
});
