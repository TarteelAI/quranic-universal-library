// Pure menu extraction, filtering, ranking, highlighting, and recent-item helpers
// for the CMS Cmd+K menu search palette.

export const RECENT_STORAGE_KEY = 'qul_cms_recent_menus_v1';
export const MAX_RECENT_ITEMS = 6;
export const TOP_LEVEL_SECTION = 'Top level';

function cleanText(value) {
  return (value || '').replace(/\s+/g, ' ').trim();
}

export function normalizeUrlPath(href) {
  if (!href) return '';
  try {
    const parsed = new URL(href, 'http://localhost');
    return parsed.pathname.replace(/\/+$/, '') || '/';
  } catch {
    return href.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  }
}

function isNavigableHref(href) {
  if (!href) return false;
  const trimmed = href.trim();
  if (!trimmed || trimmed === '#') return false;
  if (/^javascript:/i.test(trimmed)) return false;
  return true;
}

function directChildElement(parent, tagName) {
  const upper = tagName.toUpperCase();
  for (const child of parent.children) {
    if (child.tagName === upper) return child;
  }
  return null;
}

/**
 * Extracts all navigable menu items from ActiveAdmin's `#tabs` list while
 * preserving parent hierarchy, display order, and active-page state.
 */
export function extractMenuItems(tabsElement, currentPath = '') {
  if (!tabsElement) return [];

  const normalizedCurrent = normalizeUrlPath(currentPath);
  const items = [];
  const seen = new Set();

  const walkList = (ul, parents) => {
    for (const li of ul.children) {
      if (li.tagName !== 'LI') continue;

      const link = directChildElement(li, 'A');
      const labelEl = link || directChildElement(li, 'SPAN');
      const label = cleanText(labelEl ? labelEl.textContent : '');
      const href = link ? link.getAttribute('href') : null;
      const submenu = directChildElement(li, 'UL');

      if (link && label && isNavigableHref(href)) {
        const urlPath = normalizeUrlPath(href);
        const key = `${parents.join('>')}|${label}|${href}`;
        if (!seen.has(key)) {
          seen.add(key);
          const section = parents[0] || TOP_LEVEL_SECTION;
          const isCurrent =
            li.classList.contains('current') ||
            (Boolean(normalizedCurrent) && urlPath === normalizedCurrent);

          items.push({
            id: `cms-menu-item-${items.length}`,
            label,
            href,
            urlPath,
            parents: [...parents],
            section,
            breadcrumb: parents.length > 0 ? `${parents.join(' › ')} › ${label}` : label,
            parentPath: parents.join(' › '),
            current: isCurrent,
          });
        }
      }

      if (submenu) {
        const nextParents = label ? [...parents, label] : parents;
        walkList(submenu, nextParents);
      }
    }
  };

  walkList(tabsElement, []);
  return items;
}

/**
 * Returns unique menu sections in header order with item counts.
 */
export function extractSections(items) {
  const map = new Map();
  for (const item of items) {
    const existing = map.get(item.section);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(item.section, { name: item.section, count: 1 });
    }
  }
  return Array.from(map.values());
}

export function tokenizeQuery(query) {
  return cleanText(query)
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
}

function isWordBoundary(text, index) {
  if (index === 0) return true;
  const prev = text[index - 1];
  return /[\s_\-/›]/.test(prev);
}

/**
 * Scores a fuzzy subsequence match of `needle` inside `haystack`.
 * Returns null if not a subsequence, otherwise { score, indices }.
 */
function fuzzySubsequence(haystack, needle) {
  const indices = [];
  let searchFrom = 0;
  let consecutive = 0;
  let boundaryHits = 0;

  for (let i = 0; i < needle.length; i += 1) {
    const ch = needle[i];
    const found = haystack.indexOf(ch, searchFrom);
    if (found === -1) return null;

    if (indices.length > 0 && found === indices[indices.length - 1] + 1) {
      consecutive += 1;
    }
    if (isWordBoundary(haystack, found)) {
      boundaryHits += 1;
    }

    indices.push(found);
    searchFrom = found + 1;
  }

  const span = indices[indices.length - 1] - indices[0] + 1;
  const compactness = needle.length / span;
  const score = 15 + boundaryHits * 6 + consecutive * 4 + compactness * 10;
  return { score, indices };
}

function scoreTokenAgainstField(field, token, weights) {
  if (!field) return 0;
  const idx = field.indexOf(token);
  if (idx !== -1) {
    if (field === token) return weights.exact;
    if (idx === 0) return weights.prefix;
    if (isWordBoundary(field, idx)) return weights.boundary;
    return weights.substring;
  }

  if (weights.allowFuzzy && token.length >= 2) {
    const fuzzy = fuzzySubsequence(field, token);
    if (fuzzy) return Math.min(weights.substring - 1, fuzzy.score * weights.fuzzyScale);
  }

  return 0;
}

const LABEL_WEIGHTS = {
  exact: 120,
  prefix: 95,
  boundary: 80,
  substring: 60,
  allowFuzzy: true,
  fuzzyScale: 0.7,
};

const PARENT_WEIGHTS = {
  exact: 65,
  prefix: 55,
  boundary: 48,
  substring: 38,
  allowFuzzy: false,
  fuzzyScale: 0,
};

const URL_WEIGHTS = {
  exact: 45,
  prefix: 36,
  boundary: 32,
  substring: 25,
  allowFuzzy: false,
  fuzzyScale: 0,
};

export function scoreMenuItem(item, query) {
  const normalizedQuery = cleanText(query).toLowerCase();
  if (!normalizedQuery) return 1;

  const labelLower = item.label.toLowerCase();
  const parentLower = item.parentPath.toLowerCase();
  const combinedLower = parentLower ? `${parentLower} ${labelLower}` : labelLower;
  const urlLower = item.urlPath.toLowerCase().replace(/^\/cms\/?/, '');
  const urlWords = urlLower.replace(/[/_-]+/g, ' ');

  const tokens = tokenizeQuery(normalizedQuery);
  let totalScore = 0;

  // Whole-query bonuses so exact or prefix phrase matches float cleanly to the top.
  if (labelLower === normalizedQuery) totalScore += 200;
  else if (labelLower.startsWith(normalizedQuery)) totalScore += 130;
  else if (labelLower.includes(normalizedQuery)) totalScore += 70;
  else if (combinedLower.includes(normalizedQuery)) totalScore += 50;

  for (const token of tokens) {
    const labelScore = scoreTokenAgainstField(labelLower, token, LABEL_WEIGHTS);
    const parentScore = scoreTokenAgainstField(parentLower, token, PARENT_WEIGHTS);
    const urlScore = Math.max(
      scoreTokenAgainstField(urlLower, token, URL_WEIGHTS),
      scoreTokenAgainstField(urlWords, token, URL_WEIGHTS)
    );

    const bestTokenScore = Math.max(labelScore, parentScore, urlScore);
    if (bestTokenScore === 0) {
      // Allow single-token or multi-token fuzzy match across combined parent+label as fallback.
      const combinedFuzzy = token.length >= 2 ? fuzzySubsequence(combinedLower, token) : null;
      if (!combinedFuzzy) return 0;
      totalScore += Math.min(20, combinedFuzzy.score * 0.4);
    } else {
      totalScore += bestTokenScore;
      // Bonus when both parent menu and label participate in a multi-word query.
      if (labelScore > 0 && parentScore > 0) totalScore += 8;
    }
  }

  // Prefer shorter, more direct label matches on ties.
  totalScore -= Math.min(labelLower.length, 60) * 0.05;

  return totalScore;
}

/**
 * Filters and ranks menu items by query and optional parent section filter.
 */
export function matchMenuItems(items, query = '', sectionFilter = '') {
  const filteredBySection =
    sectionFilter && sectionFilter !== 'All'
      ? items.filter((item) => item.section === sectionFilter)
      : items;

  const normalizedQuery = cleanText(query);
  if (!normalizedQuery) {
    return filteredBySection.map((item, index) => ({ item, score: 0, order: index }));
  }

  const scored = [];
  filteredBySection.forEach((item, index) => {
    const score = scoreMenuItem(item, normalizedQuery);
    if (score > 0) {
      scored.push({ item, score, order: index });
    }
  });

  scored.sort((a, b) => b.score - a.score || a.order - b.order);
  return scored;
}

/**
 * Computes merged [start, end] highlight ranges in `text` for the given query.
 */
export function highlightRanges(text, query) {
  if (!text || !query) return [];
  const tokens = tokenizeQuery(query);
  if (tokens.length === 0) return [];

  const lower = text.toLowerCase();
  const ranges = [];

  for (const token of tokens) {
    let pos = 0;
    let matchedSubstring = false;
    while (pos < lower.length) {
      const idx = lower.indexOf(token, pos);
      if (idx === -1) break;
      ranges.push([idx, idx + token.length]);
      pos = idx + token.length;
      matchedSubstring = true;
    }

    if (!matchedSubstring && token.length >= 2) {
      const fuzzy = fuzzySubsequence(lower, token);
      if (fuzzy) {
        for (const index of fuzzy.indices) {
          ranges.push([index, index + 1]);
        }
      }
    }
  }

  if (ranges.length === 0) return [];

  ranges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged = [ranges[0]];
  for (let i = 1; i < ranges.length; i += 1) {
    const [start, end] = ranges[i];
    const prev = merged[merged.length - 1];
    if (start <= prev[1]) {
      prev[1] = Math.max(prev[1], end);
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}

/**
 * Returns window.localStorage, or null when the browser blocks site data: reading the
 * property itself throws a SecurityError then, before any getItem call.
 */
export function safeLocalStorage(win = typeof window === 'undefined' ? undefined : window) {
  try {
    return win ? win.localStorage : null;
  } catch {
    return null;
  }
}

export function loadRecentHrefs(storage) {
  if (!storage) return [];
  try {
    const raw = storage.getItem(RECENT_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((entry) => typeof entry === 'string' && entry.length > 0).slice(0, MAX_RECENT_ITEMS);
  } catch {
    return [];
  }
}

export function recordRecentHref(storage, href) {
  if (!storage || !href) return [];
  const existing = loadRecentHrefs(storage);
  const next = [href, ...existing.filter((item) => item !== href)].slice(0, MAX_RECENT_ITEMS);
  try {
    storage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
  return next;
}
