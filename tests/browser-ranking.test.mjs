import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const appSource = readFileSync(new URL('../public/assets/app.js', import.meta.url), 'utf8');
const stylesSource = readFileSync(new URL('../public/assets/styles.css', import.meta.url), 'utf8');

const controlIds = [
  'country', 'period', 'metric', 'activity-filter', 'search', 'rows', 'cards',
  'empty', 'status-text', 'summary-country', 'summary-period', 'summary-count',
  'summary-method', 'summary-updated', 'index-heading', 'contributions-heading',
  'prs-heading', 'reviews-heading'
];

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.dataset = {};
    this.listeners = new Map();
    this.value = '';
    this.textContent = '';
    this.hidden = false;
    this.disabled = false;
    this.attributes = new Map();
  }

  append(...elements) { this.children.push(...elements); }
  replaceChildren(...elements) { this.children = elements; }
  addEventListener(type, listener) { this.listeners.set(type, listener); }
  dispatch(type) {
    const listener = this.listeners.get(type);
    assert.ok(listener, 'Expected registered listener for ' + type);
    listener();
  }
  setAttribute(name, value) { this.attributes.set(name, value); }
  removeAttribute(name) { this.attributes.delete(name); }
}

function developer(rank) {
  const target = rank === 15;
  return {
    login: target ? 'rizonesoft' : 'developer-' + rank,
    name: 'Synthetic Developer ' + rank,
    rank,
    avatarUrl: 'https://example.test/avatar.png',
    scores: { overall: 100 - rank },
    location: { raw: 'Johannesburg, South Africa' },
    metrics: {
      contributions365d: rank === 1 ? 0 : 200 - rank,
      pullRequests365d: target ? 321 : 10,
      reviews365d: target ? 12 : 6,
      starsReceived: 40,
      followers: 5
    },
    metricsByYear: {
      2025: {
        contributions: 100 - rank,
        commits: target ? 41 : 2,
        issues: target ? 31 : 1,
        pullRequests: target ? 21 : 1,
        reviews: target ? 42 : 1
      },
      2026: {
        contributions: 80 - rank,
        commits: 2,
        issues: 3,
        pullRequests: 4,
        reviews: target ? 19 : 1
      }
    }
  };
}

async function renderSyntheticLeaderboard() {
  const elements = new Map(controlIds.map((id) => [id, new FakeElement(id)]));
  const document = {
    querySelector(selector) { return elements.get(selector.slice(1)); },
    createElement(tagName) { return new FakeElement(tagName); },
    documentElement: new FakeElement('html')
  };
  const countries = [{ code: 'ZA', name: 'South Africa', dataset: 'data/za.json', status: 'live' }];
  const dataset = {
    country: { code: 'ZA', name: 'South Africa' },
    methodology: { version: 'test' },
    availableYears: [2026, 2025],
    calendarWindows: [{ year: 2026, complete: false }, { year: 2025, complete: true }],
    developers: Array.from({ length: 25 }, (_, index) => developer(index + 1))
  };
  const fetch = async (url) => {
    assert.ok(url === 'data/countries.json' || url === 'data/za.json', 'Unexpected URL ' + url);
    return {
      ok: true,
      json: async () => url === 'data/countries.json' ? countries : dataset
    };
  };

  runInNewContext(appSource, {
    document, fetch, AbortController, setTimeout, clearTimeout,
    console: { error: (error) => { throw error; } }
  }, { filename: 'public/assets/app.js' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(elements.get('rows').children.length, 20, 'Initial country load must finish');
  return elements;
}

function select(elements, id, value, event = 'change') {
  const control = elements.get(id);
  control.value = value;
  control.dispatch(event);
}

function firstTableRank(elements) {
  return elements.get('rows').children[0].children[0];
}

function firstCardRank(elements) {
  return elements.get('cards').children[0].children[0].children[0];
}

function firstCardMetrics(elements) {
  const card = elements.get('cards').children[0];
  return card.children[1].children.map((item) => ({
    label: item.children[0].textContent,
    value: item.children[1].textContent
  }));
}

function assertRanks(elements, rank) {
  const desktop = firstTableRank(elements);
  const mobile = firstCardRank(elements);
  assert.equal(desktop.textContent, String(rank));
  assert.equal(mobile.textContent, '#' + rank);
  assert.equal(desktop.dataset.rank, String(rank));
  assert.equal(mobile.dataset.rank, String(rank));
}

test('text search retains actual rank on desktop and mobile without false first-place highlighting', async () => {
  const elements = await renderSyntheticLeaderboard();
  assertRanks(elements, 1);
  select(elements, 'search', 'rizonesoft', 'input');

  assert.equal(elements.get('rows').children.length, 1);
  assert.equal(elements.get('cards').children.length, 1);
  assertRanks(elements, 15);
  assert.notEqual(firstTableRank(elements).dataset.rank, '1');
  assert.notEqual(firstCardRank(elements).dataset.rank, '1');
});

test('search retains a position outside the 20-row display limit', async () => {
  const elements = await renderSyntheticLeaderboard();
  select(elements, 'search', 'developer-24', 'input');
  assertRanks(elements, 24);
});

test('active-contributor filter establishes positions before text search', async () => {
  const elements = await renderSyntheticLeaderboard();
  select(elements, 'activity-filter', 'active');
  select(elements, 'search', 'rizonesoft', 'input');
  assertRanks(elements, 14);
});

test('selected rolling metric changes both ranking and visible mobile value', async () => {
  const elements = await renderSyntheticLeaderboard();
  select(elements, 'search', 'rizonesoft', 'input');
  select(elements, 'metric', 'pullRequests');
  assertRanks(elements, 1);
  assert.deepEqual(firstCardMetrics(elements)[0], {
    label: 'Pull requests · Rolling 365 days', value: '321'
  });
  select(elements, 'metric', 'reviews');
  assert.deepEqual(firstCardMetrics(elements)[0], {
    label: 'Reviews · Rolling 365 days', value: '12'
  });
});

test('mobile cards expose each selected calendar-year metric from that year', async () => {
  const elements = await renderSyntheticLeaderboard();
  select(elements, 'search', 'rizonesoft', 'input');
  select(elements, 'period', '2025');

  for (const [metric, label, value] of [
    ['commits', 'Commits · 2025', '41'],
    ['issues', 'Issues · 2025', '31'],
    ['pullRequests', 'Pull requests · 2025', '21'],
    ['reviews', 'Reviews · 2025', '42']
  ]) {
    select(elements, 'metric', metric);
    assert.deepEqual(firstCardMetrics(elements)[0], { label, value });
  }

  select(elements, 'period', '2026');
  select(elements, 'metric', 'reviews');
  assert.deepEqual(firstCardMetrics(elements)[0], {
    label: 'Reviews · 2026 YTD', value: '19'
  });
});

test('selected standard card metric is not duplicated', async () => {
  const elements = await renderSyntheticLeaderboard();
  for (const [metric, label] of [
    ['overall', 'Current Index'],
    ['stars', 'Current Stars'],
    ['followers', 'Current Followers'],
    ['contributions', 'Contributions · Rolling 365 days']
  ]) {
    select(elements, 'metric', metric);
    const metrics = firstCardMetrics(elements);
    assert.equal(metrics[0].label, label);
    assert.equal(metrics.filter((item) => item.label === label).length, 1);
  }
});

test('mobile CSS exposes cards and hides the table at 680px or less', () => {
  const mobileRule = stylesSource.slice(stylesSource.indexOf('@media (max-width: 680px)'));
  assert.ok(mobileRule.startsWith('@media (max-width: 680px)'));
  assert.match(mobileRule, /\.table-wrap\s*\{\s*display:\s*none;/);
  assert.match(mobileRule, /\.cards\s*\{\s*display:\s*block;/);
});
