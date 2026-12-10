const state = {
  players: [],
  capFilter: 'all',
  seasonFilter: 'all',
  roleFilter: 'All',
  searchQuery: ''
};

const statTotal = document.getElementById('stat-total');
const statCapped = document.getElementById('stat-capped');
const statUncapped = document.getElementById('stat-uncapped');
const showingCount = document.getElementById('showing-count');
const tbody = document.getElementById('players-tbody');
const capTabs = document.getElementById('cap-tabs');
const searchInput = document.getElementById('player-search');
const seasonSelect = document.getElementById('season-filter');
const roleSelect = document.getElementById('role-filter');

const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIcon = document.getElementById('theme-icon');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('apl_theme', theme);
  if (themeIcon) themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
}

function initTheme() {
  const saved = localStorage.getItem('apl_theme');
  const preferred = window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  applyTheme(saved || preferred);
}

themeToggleBtn?.addEventListener('click', () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
});

initTheme();

const COUNTRY_FLAGS = {
  India: '🇮🇳', Australia: '🇦🇺', England: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'South Africa': '🇿🇦',
  'New Zealand': '🇳🇿', 'West Indies': '🌴', Afghanistan: '🇦🇫',
  'Sri Lanka': '🇱🇰', Bangladesh: '🇧🇩', Pakistan: '🇵🇰', Zimbabwe: '🇿🇼', Ireland: '🇮🇪'
};

function getCountryBadge(country = 'India') {
  const flag = COUNTRY_FLAGS[country] || '🏳️';
  return country !== 'India' ? `✈️ ${flag} ${country}` : `${flag} ${country}`;
}

function formatMoney(lakhs) {
  const val = Number(lakhs);
  return val >= 100 ? `₹${(val / 100).toFixed(2)} Cr` : `₹${val} L`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderPlayers() {
  const q = state.searchQuery.trim().toLowerCase();
  const filtered = state.players.filter((p) => {
    if (state.capFilter === 'capped' && !p.capped) return false;
    if (state.capFilter === 'uncapped' && p.capped) return false;
    if (state.seasonFilter !== 'all' && !(p.season || '').includes(state.seasonFilter)) return false;
    if (state.roleFilter !== 'All' && p.category !== state.roleFilter) return false;
    if (q) {
      const hay = `${p.lotNumber} ${p.title} ${p.country} ${p.category} ${p.season || ''} ${p.stats}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  showingCount.textContent = String(filtered.length);

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="8" style="text-align:center; padding: 2rem; color: var(--ink-muted);">
          No players match your search criteria.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (p) => `
      <tr>
        <td class="num-cell">${escapeHtml(p.lotNumber)}</td>
        <td class="player-name-cell">
          <div class="player-cell-flex">
            <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}" class="player-thumb" loading="lazy">
            <span>${escapeHtml(p.title)}</span>
          </div>
        </td>
        <td>${escapeHtml(getCountryBadge(p.country))}</td>
        <td>
          <span class="cap-badge ${p.capped ? 'is-capped' : 'is-uncapped'}">
            ${escapeHtml(p.cappedLabel)}
          </span>
        </td>
        <td><span class="role-pill">${escapeHtml(p.season || '2026')}</span></td>
        <td><span class="role-pill">${escapeHtml(p.category)}</span></td>
        <td class="num-cell"><strong>${formatMoney(p.basePrice)}</strong></td>
        <td class="num-cell">${p.matches}</td>
        <td class="stats-cell">${escapeHtml(p.stats)}</td>
      </tr>
    `
    )
    .join('');
}

async function init() {
  const res = await fetch('/api/players');
  const data = await res.json();
  state.players = data.players || [];
  statTotal.textContent = String(data.total || state.players.length);
  statCapped.textContent = String(data.cappedCount || 0);
  statUncapped.textContent = String(data.uncappedCount || 0);
  renderPlayers();
}

capTabs.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-cap]');
  if (!btn) return;
  state.capFilter = btn.dataset.cap;
  for (const tab of capTabs.querySelectorAll('.tab-btn')) {
    const active = tab === btn;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  renderPlayers();
});

searchInput.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderPlayers();
});

seasonSelect?.addEventListener('change', (e) => {
  state.seasonFilter = e.target.value;
  renderPlayers();
});

roleSelect.addEventListener('change', (e) => {
  state.roleFilter = e.target.value;
  renderPlayers();
});

init();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
