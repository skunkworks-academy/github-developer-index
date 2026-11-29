(() => {
  'use strict';

  const els = {
    country: document.querySelector('#country'),
    period: document.querySelector('#period'),
    metric: document.querySelector('#metric'),
    activityFilter: document.querySelector('#activity-filter'),
    search: document.querySelector('#search'),
    rows: document.querySelector('#rows'),
    cards: document.querySelector('#cards'),
    empty: document.querySelector('#empty'),
    status: document.querySelector('#status-text'),
    summaryCountry: document.querySelector('#summary-country'),
    summaryPeriod: document.querySelector('#summary-period'),
    summaryCount: document.querySelector('#summary-count'),
    summaryMethod: document.querySelector('#summary-method'),
    summaryUpdated: document.querySelector('#summary-updated'),
    indexHeading: document.querySelector('#index-heading'),
    contributionsHeading: document.querySelector('#contributions-heading'),
    prsHeading: document.querySelector('#prs-heading'),
    reviewsHeading: document.querySelector('#reviews-heading')
  };

  const state = {
    countries: [],
    dataset: null,
    datasetPath: null,
    query: '',
    period: 'rolling',
    metric: 'overall',
    activityFilter: 'all',
    loadSequence: 0
  };

  const fmt = new Intl.NumberFormat();
  const RETRYABLE_HTTP_STATUSES = new Set([408, 425, 429, 500, 502, 503, 504]);

  const rollingMetricOptions = [
    ['overall', 'Developer Index'],
    ['contributions', 'Contributions · 365d'],
    ['stars', 'Stars received'],
    ['followers', 'Followers'],
    ['pullRequests', 'Pull requests · 365d'],
    ['reviews', 'Reviews · 365d']
  ];

  const yearMetricOptions = [
    ['contributions', 'Contributions'],
    ['commits', 'Commits'],
    ['pullRequests', 'Pull requests'],
    ['reviews', 'Reviews'],
    ['issues', 'Issues']
  ];

  function clean(value, fallback = '—') {
    const text = value == null ? '' : String(value).trim();
    return text || fallback;
  }

  function delay(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  async function fetchJson(url, { attempts = 3, timeoutMs = 10000 } = {}) {
    let lastError = null;

    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
        if (!response.ok) {
          const error = new Error(`Request failed (${response.status}) for ${url}.`);
          error.status = response.status;
          if (!RETRYABLE_HTTP_STATUSES.has(response.status) || attempt === attempts) throw error;
          lastError = error;
        } else {
          const payload = await response.json();
          if (!payload || typeof payload !== 'object') {
            throw new Error(`Invalid JSON payload returned for ${url}.`);
          }
          return payload;
        }
      } catch (error) {
        const retryable = error?.name === 'AbortError'
          || error instanceof TypeError
          || RETRYABLE_HTTP_STATUSES.has(Number(error?.status));
        if (!retryable || attempt === attempts) throw error;
        lastError = error;
      } finally {
        clearTimeout(timeout);
      }

      await delay(Math.min(250 * (2 ** (attempt - 1)), 1500));
    }

    throw lastError ?? new Error(`Unable to load ${url}.`);
  }

  function selectedActivity(developer) {
    if (state.period === 'rolling') {
      return {
        contributions: Number(developer.metrics?.contributions365d ?? 0),
        commits: Number(developer.metrics?.commits365d ?? 0),
        issues: Number(developer.metrics?.issues365d ?? 0),
        pullRequests: Number(developer.metrics?.pullRequests365d ?? 0),
        reviews: Number(developer.metrics?.reviews365d ?? 0)
      };
    }

    const yearly = developer.metricsByYear?.[state.period] ?? {};
    return {
      contributions: Number(yearly.contributions ?? 0),
      commits: Number(yearly.commits ?? 0),
      issues: Number(yearly.issues ?? 0),
      pullRequests: Number(yearly.pullRequests ?? 0),
      reviews: Number(yearly.reviews ?? 0)
    };
  }

  function isActiveContributor(developer) {
    return selectedActivity(developer).contributions > 0;
  }

  function metricValue(developer) {
    const activity = selectedActivity(developer);

    switch (state.metric) {
      case 'overall': return Number(developer.scores?.overall ?? 0);
      case 'stars': return Number(developer.metrics?.starsReceived ?? 0);
      case 'followers': return Number(developer.metrics?.followers ?? 0);
      case 'commits': return activity.commits;
      case 'issues': return activity.issues;
      case 'pullRequests': return activity.pullRequests;
      case 'reviews': return activity.reviews;
      case 'contributions':
      default:
        return activity.contributions;
    }
  }

  function filteredDevelopers() {
    const source = Array.isArray(state.dataset?.developers) ? [...state.dataset.developers] : [];
    const activityFiltered = state.activityFilter === 'active'
      ? source.filter(isActiveContributor)
      : source;

    activityFiltered.sort((a, b) => metricValue(b) - metricValue(a) || a.rank - b.rank);

    // Rank after activity and metric selection, before text search.
    const ranked = activityFiltered.map((developer, index) => ({ developer, position: index + 1 }));
    const query = state.query.trim().toLowerCase();
    if (!query) return ranked;

    return ranked.filter(({ developer }) => [
      developer.login,
      developer.name,
      developer.company,
      developer.location?.raw
    ].map((value) => clean(value, '')).join(' ').toLowerCase().includes(query));
  }

  function currentDevelopers() {
    return filteredDevelopers().slice(0, 20);
  }

  function developerIdentity(developer) {
    const wrap = document.createElement('div');
    wrap.className = 'developer';

    const avatar = document.createElement('img');
    avatar.className = 'avatar';
    avatar.src = developer.avatarUrl;
    avatar.alt = '';
    avatar.loading = 'lazy';
    avatar.referrerPolicy = 'no-referrer';

    const link = document.createElement('a');
    link.className = 'profile';
    link.href = developer.profileUrl || `https://github.com/${encodeURIComponent(developer.login)}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';

    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = clean(developer.name, developer.login);
    const handle = document.createElement('div');
    handle.className = 'handle';
    handle.textContent = `@${developer.login}`;
    link.append(name, handle);
    wrap.append(avatar, link);
    return wrap;
  }

  function numberCell(value) {
    const cell = document.createElement('td');
    cell.className = 'num';
    cell.textContent = fmt.format(Number(value ?? 0));
    return cell;
  }

  function periodLabel() {
    if (state.period === 'rolling') return 'Rolling 365 days';

    const year = Number(state.period);
    const window = state.dataset?.calendarWindows?.find((item) => Number(item.year) === year);
    return window?.complete === false ? `${year} YTD` : String(year);
  }

  function renderTable(developers) {
    els.rows.replaceChildren();
    for (const { developer, position } of developers) {
      const activity = selectedActivity(developer);
      const row = document.createElement('tr');
      const rank = document.createElement('td');
      rank.className = 'rank';
      rank.dataset.rank = String(position);
      rank.textContent = String(position);
      const identity = document.createElement('td');
      identity.append(developerIdentity(developer));
      const score = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'score';
      badge.textContent = Number(developer.scores?.overall ?? 0).toFixed(2);
      score.append(badge);
      row.append(
        rank,
        identity,
        score,
        numberCell(activity.contributions),
        numberCell(developer.metrics?.starsReceived),
        numberCell(developer.metrics?.followers),
        numberCell(activity.pullRequests),
        numberCell(activity.reviews)
      );
      els.rows.append(row);
    }
  }

  function selectedMetricLabel() {
    const labels = {
      overall: 'Current Index',
      contributions: 'Contributions',
      stars: 'Current Stars',
      followers: 'Current Followers',
      commits: 'Commits',
      issues: 'Issues',
      pullRequests: 'Pull requests',
      reviews: 'Reviews'
    };
    if (['overall', 'stars', 'followers'].includes(state.metric)) return labels[state.metric];
    return `${labels[state.metric] ?? 'Contributions'} · ${periodLabel()}`;
  }

  function renderCards(developers) {
    els.cards.replaceChildren();
    for (const { developer, position } of developers) {
      const activity = selectedActivity(developer);
      const card = document.createElement('article');
      card.className = 'card';
      const head = document.createElement('div');
      head.className = 'card-head';
      const rank = document.createElement('div');
      rank.className = 'card-rank rank';
      rank.dataset.rank = String(position);
      rank.textContent = `#${position}`;
      head.append(rank, developerIdentity(developer));

      const metricsGrid = document.createElement('div');
      metricsGrid.className = 'card-metrics';
      const selectedLabel = selectedMetricLabel();
      const selectedValue = state.metric === 'overall'
        ? Number(developer.scores?.overall ?? 0).toFixed(2)
        : fmt.format(metricValue(developer));
      const items = [
        [selectedLabel, selectedValue],
        ...[
          ['Current Index', Number(developer.scores?.overall ?? 0).toFixed(2)],
          [`Contributions · ${periodLabel()}`, fmt.format(activity.contributions)],
          ['Current Stars', fmt.format(Number(developer.metrics?.starsReceived ?? 0))],
          ['Current Followers', fmt.format(Number(developer.metrics?.followers ?? 0))]
        ].filter(([label]) => label !== selectedLabel)
      ];
      for (const [label, value] of items) {
        const item = document.createElement('div');
        item.className = 'metric';
        const labelNode = document.createElement('span');
        labelNode.textContent = label;
        const valueNode = document.createElement('strong');
        valueNode.textContent = value;
        item.append(labelNode, valueNode);
        metricsGrid.append(item);
      }
      card.append(head, metricsGrid);
      els.cards.append(card);
    }
  }

  function setPeriodOptions() {
    els.period.replaceChildren();

    const rolling = document.createElement('option');
    rolling.value = 'rolling';
    rolling.textContent = 'Rolling 365 days';
    els.period.append(rolling);

    const years = Array.isArray(state.dataset?.availableYears)
      ? state.dataset.availableYears.map(Number).filter(Number.isFinite)
      : [];

    for (const year of years) {
      const option = document.createElement('option');
      option.value = String(year);
      const window = state.dataset?.calendarWindows?.find((item) => Number(item.year) === year);
      option.textContent = window?.complete === false ? `${year} (YTD)` : String(year);
      els.period.append(option);
    }

    state.period = 'rolling';
    els.period.value = state.period;
    els.period.disabled = years.length === 0;
  }

  function setMetricOptions() {
    const options = state.period === 'rolling' ? rollingMetricOptions : yearMetricOptions;
    const supported = new Set(options.map(([value]) => value));

    if (!supported.has(state.metric)) {
      state.metric = state.period === 'rolling' ? 'overall' : 'contributions';
    }

    els.metric.replaceChildren();
    for (const [value, label] of options) {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = label;
      els.metric.append(option);
    }
    els.metric.value = state.metric;
  }

  function updateHeadings() {
    const scope = state.period === 'rolling' ? '365d' : periodLabel();
    els.indexHeading.textContent = 'Current Index';
    els.contributionsHeading.textContent = `Contributions · ${scope}`;
    els.prsHeading.textContent = `PRs · ${scope}`;
    els.reviewsHeading.textContent = `Reviews · ${scope}`;
  }

  function render() {
    const developers = currentDevelopers();
    const total = state.dataset?.developers?.length ?? 0;
    const activeTotal = Array.isArray(state.dataset?.developers)
      ? state.dataset.developers.filter(isActiveContributor).length
      : 0;
    const filteredTotal = filteredDevelopers().length;
    const hasData = total > 0;
    const period = periodLabel();

    updateHeadings();
    els.summaryCountry.textContent = clean(state.dataset?.country?.name);
    els.summaryPeriod.textContent = period;
    els.summaryCount.textContent = fmt.format(total);
    els.summaryMethod.textContent = `v${clean(state.dataset?.methodology?.version, '—')}`;
    els.summaryUpdated.textContent = state.dataset?.generatedAt
      ? new Date(state.dataset.generatedAt).toLocaleString()
      : 'Awaiting first refresh';

    if (hasData) {
      const activityText = state.activityFilter === 'active'
        ? `${fmt.format(activeTotal)} active contributors in ${period}`
        : `${fmt.format(total)} indexed developers`;
      els.status.textContent = `${activityText}. Showing ${developers.length} of ${fmt.format(filteredTotal)} matching results.`;
    } else {
      els.status.textContent = 'Dataset is ready; run the refresh workflow to populate live GitHub data.';
    }

    els.empty.hidden = developers.length !== 0;
    els.empty.textContent = hasData
      ? state.activityFilter === 'active'
        ? 'No active contributors match the current country, period and search filters.'
        : 'No developers match the current search and period.'
      : 'No live developer records yet. Trigger “Refresh GitHub Developer Index” in GitHub Actions.';

    renderTable(developers);
    renderCards(developers);
  }

  function assertDatasetShape(dataset, datasetPath) {
    const country = state.countries.find((item) => item.dataset === datasetPath);
    if (!country) throw new Error('Selected country is not present in the country registry.');
    if (!Array.isArray(dataset?.developers)) throw new Error('Country dataset is missing its developer list.');
    if (dataset?.country?.code !== country.code) {
      throw new Error(`Country dataset mismatch: expected ${country.code}, received ${clean(dataset?.country?.code, 'unknown')}.`);
    }
  }

  async function loadCountry(datasetPath) {
    const requestId = ++state.loadSequence;
    const previousPath = state.datasetPath;
    els.status.textContent = 'Loading country dataset…';
    els.country.disabled = true;
    document.documentElement.setAttribute('aria-busy', 'true');

    try {
      const dataset = await fetchJson(datasetPath);
      if (requestId !== state.loadSequence) return;

      assertDatasetShape(dataset, datasetPath);
      state.dataset = dataset;
      state.datasetPath = datasetPath;
      state.query = '';
      state.metric = 'overall';
      els.search.value = '';
      setPeriodOptions();
      setMetricOptions();
      render();
    } catch (error) {
      if (requestId !== state.loadSequence) return;
      console.error(error);

      if (previousPath && state.dataset) {
        els.country.value = previousPath;
        render();
        els.status.textContent = `Unable to load the selected country. Showing the previous dataset. ${error.message ?? ''}`.trim();
      } else {
        els.status.textContent = error.message || 'Unable to load the leaderboard.';
        els.empty.hidden = false;
        els.empty.textContent = 'Leaderboard data could not be loaded. Retry in a moment.';
      }
    } finally {
      if (requestId === state.loadSequence) {
        els.country.disabled = state.countries.length < 2;
        document.documentElement.removeAttribute('aria-busy');
      }
    }
  }

  async function init() {
    try {
      const countries = await fetchJson('data/countries.json');
      if (!Array.isArray(countries)) throw new Error('Country registry has an invalid format.');
      state.countries = countries.filter((country) =>
        country?.code && country?.name && country?.dataset
      );
      els.country.replaceChildren();

      for (const country of state.countries) {
        const option = document.createElement('option');
        option.value = country.dataset;
        option.textContent = country.status === 'pending' ? `${country.name} · pending` : country.name;
        els.country.append(option);
      }

      if (!state.countries.length) throw new Error('Country registry is empty or contains no valid entries.');
      const initialCountry = state.countries.find((country) => country.code === 'ZA' && country.status === 'live')
        ?? state.countries.find((country) => country.status === 'live')
        ?? state.countries[0];
      els.country.value = initialCountry.dataset;
      await loadCountry(initialCountry.dataset);
    } catch (error) {
      console.error(error);
      els.status.textContent = error.message || 'Unable to load the leaderboard.';
      els.empty.hidden = false;
      els.empty.textContent = 'Leaderboard data could not be loaded. Retry in a moment.';
      document.documentElement.removeAttribute('aria-busy');
    }
  }

  els.country.addEventListener('change', () => { loadCountry(els.country.value); });
  els.period.addEventListener('change', () => {
    state.period = els.period.value;
    setMetricOptions();
    render();
  });
  els.metric.addEventListener('change', () => { state.metric = els.metric.value; render(); });
  els.activityFilter.addEventListener('change', () => {
    state.activityFilter = els.activityFilter.value;
    render();
  });
  els.search.addEventListener('input', () => { state.query = els.search.value; render(); });

  init();
})();