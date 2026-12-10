const urlParams = new URLSearchParams(location.search);
const initialRoom = (urlParams.get('room') || localStorage.getItem('apl_room_code') || 'APL-MAIN').toUpperCase();

const state = {
  roomCode: initialRoom,
  roomName: 'APL 2026 Mega Auction Hall',
  purseLakhs: 10000,
  featuredLotId: null,
  participants: [],
  lots: [],
  activeConnections: 1,
  networkUrls: [],
  serverOffsetMs: 0,
  selectedCategory: 'All',
  searchQuery: '',
  sortBy: 'ending-soon',
  activeLotId: null,
  watchlist: new Set(JSON.parse(localStorage.getItem('apl_watchlist') || '[]')),
  profile: loadOrCreateProfile(),
  ws: null
};

function loadOrCreateProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem('apl_profile_v2') || 'null');
    if (saved && saved.bidderId && saved.teamName && saved.username) {
      return saved;
    }
  } catch {
    // ignore
  }
  const profile = {
    bidderId: `user-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
    teamName: 'Mumbai Titans',
    username: `Manager ${Math.floor(10 + Math.random() * 89)}`
  };
  localStorage.setItem('apl_profile_v2', JSON.stringify(profile));
  return profile;
}

function saveProfile(teamName, username) {
  state.profile.teamName = teamName.trim();
  state.profile.username = username.trim();
  localStorage.setItem('apl_profile_v2', JSON.stringify(state.profile));
  renderProfileBadge();
}

function getDisplayBidderName() {
  return `${state.profile.teamName} (${state.profile.username})`;
}

function getServerNow() {
  return Date.now() + state.serverOffsetMs;
}

function getMinIncrement(currentBidLakhs) {
  if (currentBidLakhs < 100) return 10;
  if (currentBidLakhs < 500) return 25;
  if (currentBidLakhs < 1500) return 50;
  return 100;
}

function getNextMinBid(lot) {
  return lot.bidCount === 0 ? lot.startingBid : lot.currentBid + getMinIncrement(lot.currentBid);
}

function formatMoney(lakhs) {
  const val = Number(lakhs);
  return val >= 100 ? `₹${(val / 100).toFixed(2)} Cr` : `₹${val} L`;
}

function formatCountdown(msRemaining) {
  if (msRemaining <= 0) return 'Sold / Closed';
  const totalSec = Math.floor(msRemaining / 1000);
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  if (hrs > 0) return `${hrs}h ${pad(mins)}m ${pad(secs)}s`;
  return `${pad(mins)}m ${pad(secs)}s`;
}

function formatRelativeTime(ts) {
  const diffSec = Math.max(0, Math.floor((getServerNow() - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  return `${Math.floor(diffMin / 60)}h ago`;
}

const COUNTRY_FLAGS = {
  India: '🇮🇳', Australia: '🇦🇺', England: '🏴󠁧󠁢󠁥󠁮󠁧󠁿', 'South Africa': '🇿🇦',
  'New Zealand': '🇳🇿', 'West Indies': '🌴', Afghanistan: '🇦🇫',
  'Sri Lanka': '🇱🇰', Bangladesh: '🇧🇩', Pakistan: '🇵🇰', Zimbabwe: '🇿🇼', Ireland: '🇮🇪'
};

function getCountryBadge(country = 'India') {
  const flag = COUNTRY_FLAGS[country] || '🏳️';
  return country !== 'India' ? `✈️ ${flag} ${country}` : `${flag} ${country}`;
}

function renderStatsGrid(statsStr = '', compact = false) {
  const parts = String(statsStr || '')
    .split('•')
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';
  const items = compact ? parts.slice(0, 3) : parts;
  return `<div class="stat-chip-grid ${compact ? 'is-compact' : ''}">${items
    .map((part) => {
      const colonIdx = part.indexOf(':');
      if (colonIdx > 0) {
        const label = part.slice(0, colonIdx).trim();
        const val = part.slice(colonIdx + 1).trim();
        return `<div class="stat-chip"><span class="stat-chip-label">${escapeHtml(label)}</span><strong class="stat-chip-val">${escapeHtml(val)}</strong></div>`;
      }
      return `<div class="stat-chip"><strong class="stat-chip-val">${escapeHtml(part)}</strong></div>`;
    })
    .join('')}</div>`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// DOM Elements
const liveStageEl = document.getElementById('live-stage');
const topBidBannerEl = document.getElementById('top-bid-banner');
const liveBidFeedEl = document.getElementById('live-bid-feed');
const purseTrackerEl = document.getElementById('purse-tracker');
const roomPurseCapEl = document.getElementById('room-purse-cap');
const joinedTeamsSidebarEl = document.getElementById('joined-teams-sidebar');
const joinedTeamsCountEl = document.getElementById('joined-teams-count');
const completedTbodyEl = document.getElementById('completed-tbody');
const completedCountEl = document.getElementById('completed-count');
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIconEl = document.getElementById('theme-icon');
const catalogEl = document.getElementById('catalog');
const syncStatusBtn = document.getElementById('sync-status-btn');
const roomCodeBadgeEl = document.getElementById('room-code-badge');
const deviceCountEl = document.getElementById('device-count');
const openTeamsModalBtn = document.getElementById('open-teams-modal-btn');
const teamsSquadsDialog = document.getElementById('teams-squads-dialog');
const teamsSquadsBody = document.getElementById('teams-squads-body');
const activeRoomNameEl = document.getElementById('active-room-name');
const participantsListEl = document.getElementById('participants-list');
const categoryTabsEl = document.getElementById('category-tabs');
const searchInputEl = document.getElementById('lot-search');
const sortSelectEl = document.getElementById('lot-sort');
const metricActiveLotsEl = document.getElementById('metric-active-lots');
const metricTotalVolumeEl = document.getElementById('metric-total-volume');
const metricDevicesEl = document.getElementById('metric-devices');
const toastRegionEl = document.getElementById('toast-region');

// Dialogs
const lotDialog = document.getElementById('lot-dialog');
const lotDialogKicker = document.getElementById('lot-dialog-kicker');
const lotDialogTitle = document.getElementById('lot-dialog-title');
const lotDialogBody = document.getElementById('lot-dialog-body');

const profileDialog = document.getElementById('profile-dialog');
const profileForm = document.getElementById('profile-form');

const syncDialog = document.getElementById('sync-dialog');
const syncRoomCodeEl = document.getElementById('sync-room-code');
const networkUrlList = document.getElementById('network-url-list');
const resetDemoBtn = document.getElementById('reset-demo-btn');

const consignDialog = document.getElementById('consign-dialog');
const consignForm = document.getElementById('consign-form');

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('apl_theme', theme);
  if (themeIconEl) themeIconEl.textContent = theme === 'dark' ? '☀️' : '🌙';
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

function setupDialogBehavior() {
  const dialogs = document.querySelectorAll('dialog');
  const needsClosedByFallback = !('closedBy' in HTMLDialogElement.prototype);

  for (const dialog of dialogs) {
    dialog.addEventListener('close', () => {
      dialog.returnValue = '';
      if (dialog === lotDialog) state.activeLotId = null;
    });

    if (needsClosedByFallback && dialog.getAttribute('closedby') === 'any') {
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = isOutside(e);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && isOutside(e)) dialog.close();
      });
    }
  }
}

function setupFormAriaSync() {
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' '));
    else el.removeAttribute('aria-describedby');
  };

  const syncAria = (el) => {
    if (!el.matches?.('input, select, textarea')) return;
    const invalid = el.matches(':user-invalid');
    el.setAttribute('aria-invalid', invalid ? 'true' : 'false');
    linkError(el, invalid);
  };

  document.querySelectorAll('input, select, textarea').forEach((el) => syncAria(el));
  document.addEventListener('blur', (e) => syncAria(e.target), true);
  document.addEventListener('input', (e) => {
    if (e.target.hasAttribute('aria-invalid')) syncAria(e.target);
  });
  document.addEventListener('invalid', (e) => syncAria(e.target), true);
  document.addEventListener('reset', (e) => {
    setTimeout(() => [...(e.target.elements || [])].forEach((el) => syncAria(el)));
  }, true);
}

function showTopBidBanner(teamName, amount, playerTitle, color) {
  if (!topBidBannerEl) return;
  topBidBannerEl.hidden = false;
  topBidBannerEl.style.setProperty('--banner-color', color || 'var(--accent)');
  topBidBannerEl.innerHTML = `
    <span class="top-bid-dot" aria-hidden="true"></span>
    <span><strong>${escapeHtml(teamName)}</strong> raised the paddle to <strong>${formatMoney(amount)}</strong> for <strong>${escapeHtml(playerTitle)}</strong></span>
  `;
  topBidBannerEl.classList.remove('is-animating');
  void topBidBannerEl.offsetWidth;
  topBidBannerEl.classList.add('is-animating');
}

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast is-${variant}`;
  toast.textContent = message;
  toastRegionEl.append(toast);
  setTimeout(() => toast.remove(), 4500);
}

function renderProfileBadge() {
  // Removed from topbar for cleaner layout
}

function renderRoomHeader() {
  if (roomCodeBadgeEl) roomCodeBadgeEl.textContent = state.roomCode;
  if (activeRoomNameEl) activeRoomNameEl.textContent = state.roomName;
  if (syncRoomCodeEl) syncRoomCodeEl.textContent = state.roomCode;

  if (!participantsListEl) return;
  if (state.participants.length === 0) {
    participantsListEl.textContent = 'Open Hall — Any franchise can bid';
  } else {
    participantsListEl.innerHTML = state.participants
      .map((p) => `<span class="team-chip">${escapeHtml(p.teamName)} (${escapeHtml(p.username)})</span>`)
      .join('');
  }
}

function renderTeamsModal() {
  if (!teamsSquadsBody) return;
  const teamsMap = new Map();
  for (const p of state.participants) {
    if (p.teamName && p.teamName !== 'Auctioneer') {
      teamsMap.set(p.teamName, {
        teamName: p.teamName,
        username: p.username,
        color: p.teamColor || '#1d4ed8',
        players: []
      });
    }
  }
  for (const lot of state.lots) {
    const owner = lot.status === 'sold' ? lot.soldTo : (lot.bidCount > 0 ? (lot.highestBidderName || '').replace(/\s*\([^)]*\)$/, '') : null);
    if (owner && owner !== 'Awaiting Paddle') {
      if (!teamsMap.has(owner)) {
        teamsMap.set(owner, { teamName: owner, username: '', color: lot.soldColor || lot.highestBidderColor || '#1d4ed8', players: [] });
      }
      teamsMap.get(owner).players.push(lot);
    }
  }

  const teams = [...teamsMap.values()];
  if (teams.length === 0) {
    teamsSquadsBody.innerHTML = '<div class="empty-state"><p>No teams have joined this room yet. Share the Room Code so franchises can enter.</p></div>';
    return;
  }

  teamsSquadsBody.innerHTML = teams
    .map((t) => {
      const spent = t.players.reduce((s, l) => s + (l.status === 'sold' ? (l.soldAmount || l.currentBid) : l.currentBid), 0);
      const rem = Math.max(0, state.purseLakhs - spent);
      const bat = t.players.filter((l) => ['Batsmen', 'Marquee', 'Wicketkeepers'].includes(l.category)).length;
      const wk = t.players.filter((l) => l.category === 'Wicketkeepers').length;
      const bowl = t.players.filter((l) => ['Fast Bowlers', 'Spinners'].includes(l.category)).length;
      const ar = t.players.filter((l) => l.category === 'All-Rounders').length;
      const foreign = t.players.filter((l) => l.country && l.country !== 'India').length;

      const rowsHtml = t.players.length
        ? t.players
            .map(
              (l) => `
              <li class="team-roster-item">
                <div class="player-cell-flex">
                  <img src="${escapeHtml(l.image)}" alt="${escapeHtml(l.title)}" class="player-thumb">
                  <div>
                    <strong>${escapeHtml(l.title)}</strong>
                    <span class="team-roster-sub">${escapeHtml(l.category)} • ${escapeHtml(getCountryBadge(l.country || 'India'))}</span>
                  </div>
                </div>
                <div class="team-roster-right">
                  <span class="cap-badge ${l.status === 'sold' ? 'is-capped' : 'is-uncapped'}">${l.status === 'sold' ? 'SOLD' : 'LEADING'}</span>
                  <strong>${formatMoney(l.soldAmount || l.currentBid)}</strong>
                </div>
              </li>
            `
            )
            .join('')
        : '<li class="feed-empty">No players acquired yet.</li>';

      return `
        <section class="team-roster-card" style="--roster-color: ${escapeHtml(t.color)}">
          <div class="team-roster-head">
            <div>
              <span class="team-color-dot" style="background: ${escapeHtml(t.color)}"></span>
              <strong>${escapeHtml(t.teamName)}</strong>
              ${t.username ? `<span class="cap-inline">(${escapeHtml(t.username)})</span>` : ''}
            </div>
            <div class="team-roster-purse">
              <span>Left: <strong>${formatMoney(rem)}</strong></span>
              <span class="cap-inline">Squad: ${t.players.length}/25</span>
            </div>
          </div>
          <div class="team-roster-reqs">
            <span>Batsmen (Min 6): <strong>${bat}/6</strong></span>
            <span>Bowlers (Min 6): <strong>${bowl}/6</strong></span>
            <span>All-Round (Min 4): <strong>${ar}/4</strong></span>
            <span>WK (Min 2): <strong>${wk}/2</strong></span>
            <span>Foreign ✈️ (Max 8): <strong>${foreign}/8</strong></span>
          </div>
          <ul class="team-roster-list">${rowsHtml}</ul>
        </section>
      `;
    })
    .join('');
}

function renderPresence() {
  const count = state.activeConnections;
  deviceCountEl.textContent = `${count} online`;
  metricDevicesEl.textContent = String(count);
}

function renderSidebar() {
  if (roomPurseCapEl) {
    roomPurseCapEl.textContent = `${formatMoney(state.purseLakhs)} Cap`;
  }

  if (joinedTeamsSidebarEl && joinedTeamsCountEl) {
    const teams = state.participants.filter((p) => p.teamName && p.teamName !== 'Auctioneer');
    joinedTeamsCountEl.textContent = `${teams.length} ${teams.length === 1 ? 'Team' : 'Teams'}`;
    joinedTeamsSidebarEl.innerHTML = teams.length
      ? teams
          .map(
            (p) => `
          <li class="purse-item">
            <div class="purse-row">
              <strong>${escapeHtml(p.teamName)}</strong>
              <span class="cap-inline">${escapeHtml(p.username)}</span>
            </div>
          </li>
        `
          )
          .join('')
      : '<li class="feed-empty">Waiting for teams to join with code…</li>';
  }

  if (completedTbodyEl && completedCountEl) {
    const soldLots = state.lots.filter((l) => l.status === 'sold');
    completedCountEl.textContent = `${soldLots.length} Sold`;
    completedTbodyEl.innerHTML = soldLots.length
      ? soldLots
          .map(
            (l) => `
          <tr>
            <td class="player-name-cell">
              <div class="player-cell-flex">
                <img src="${escapeHtml(l.image)}" alt="${escapeHtml(l.title)}" class="player-thumb">
                <span>${escapeHtml(l.title)}</span>
              </div>
            </td>
            <td>${escapeHtml(getCountryBadge(l.country))}</td>
            <td><span class="role-pill">${escapeHtml(l.category)}</span></td>
            <td><strong>${escapeHtml(l.soldTo)}</strong></td>
            <td class="num-cell"><strong>${formatMoney(l.soldAmount || l.currentBid)}</strong></td>
          </tr>
        `
          )
          .join('')
      : '<tr><td colspan="5" style="text-align:center; padding: 1.5rem; color: var(--ink-muted);">No completed/sold players yet. Use "Move to Team" on the stage above.</td></tr>';
  }

  if (liveBidFeedEl) {
    const allBids = [];
    for (const lot of state.lots) {
      for (const b of lot.bids || []) {
        allBids.push({ ...b, playerTitle: lot.title, lotNumber: lot.lotNumber, lotId: lot.id });
      }
    }
    allBids.sort((a, b) => b.timestamp - a.timestamp);
    const recent = allBids.slice(0, 12);

    liveBidFeedEl.innerHTML = recent.length
      ? recent
          .map(
            (b) => `
          <li class="sidebar-feed-item ${b.bidderId === state.profile.bidderId ? 'is-mine' : ''}">
            <div class="feed-top">
              <strong>${escapeHtml(b.bidderName)}</strong>
              <span class="feed-amount">${formatMoney(b.amount)}</span>
            </div>
            <div class="feed-sub">
              <span>#${escapeHtml(b.lotNumber)} ${escapeHtml(b.playerTitle)}</span>
              <span>${formatRelativeTime(b.timestamp)}</span>
            </div>
          </li>
        `
          )
          .join('')
      : '<li class="feed-empty">Waiting for paddles to be raised…</li>';
  }

  if (purseTrackerEl) {
    const teamTotals = new Map();
    for (const p of state.participants) {
      if (p.teamName && p.teamName !== 'Auctioneer') {
        teamTotals.set(p.teamName, { spent: 0, count: 0 });
      }
    }
    for (const lot of state.lots) {
      if (lot.bidCount > 0 && lot.highestBidderName && lot.highestBidderName !== 'Awaiting Paddle') {
        const key = lot.highestBidderName;
        const curr = teamTotals.get(key) || { spent: 0, count: 0 };
        curr.spent += lot.currentBid;
        curr.count += 1;
        teamTotals.set(key, curr);
      }
    }

    const entries = [...teamTotals.entries()].sort((a, b) => b[1].spent - a[1].spent);
    purseTrackerEl.innerHTML = entries.length
      ? entries
          .map(([team, info]) => {
            const remaining = Math.max(0, state.purseLakhs - info.spent);
            const pct = Math.min(100, Math.round((remaining / state.purseLakhs) * 100));
            return `
            <li class="purse-item">
              <div class="purse-row">
                <strong>${escapeHtml(team)}</strong>
                <span class="purse-rem">${formatMoney(remaining)} left</span>
              </div>
              <div class="purse-bar"><span style="inline-size: ${pct}%"></span></div>
              <div class="purse-meta">${info.count} ${info.count === 1 ? 'player' : 'players'} • Spent ${formatMoney(info.spent)}</div>
            </li>
          `;
          })
          .join('')
      : '<li class="feed-empty">Place a bid to track franchise purses.</li>';
  }
}

function renderMetrics() {
  const now = getServerNow();
  const activeCount = state.lots.filter((l) => l.endsAt > now).length;
  const totalVol = state.lots.reduce((sum, l) => sum + (l.bidCount > 0 ? l.currentBid : 0), 0);
  metricActiveLotsEl.textContent = String(activeCount);
  metricTotalVolumeEl.textContent = formatMoney(totalVol);
}

function getFeaturedLot() {
  if (!state.lots.length || !state.featuredLotId) return null;
  return state.lots.find((l) => l.id === state.featuredLotId) || null;
}

function renderLiveStage() {
  if (!liveStageEl) return;
  const joinedTeams = [...new Set(
    state.participants
      .filter((p) => p.teamName && p.teamName !== 'Auctioneer')
      .map((p) => p.teamName)
  )];
  const canStartStage = joinedTeams.length >= 2;
  const lot = getFeaturedLot();

  if (!lot) {
    liveStageEl.innerHTML = `
      <div class="stage-card stage-lobby-card">
        <div class="stage-header-bar">
          <div class="stage-live-tag">
            <span class="pulse-dot" aria-hidden="true"></span>
            <span>PRE-AUCTION LOBBY • ROOM ${escapeHtml(state.roomCode)}</span>
          </div>
          <div class="stage-controls">
            <button type="button" class="primary-btn compact-stage-btn" data-stage-action="force-add" title="Add player to stage immediately" aria-label="Add player immediately">+</button>
            <button type="button" class="accent-btn compact-stage-btn" data-stage-action="shuffle" ${canStartStage ? '' : 'disabled'}>
              Shuffle First Player 🔀
            </button>
          </div>
        </div>
        <div class="stage-lobby-body">
          <h2>Waiting for Franchises to Enter the Room</h2>
          <p>
            Share Room Code <strong>${escapeHtml(state.roomCode)}</strong> with your teams. At least <strong>2 teams</strong> must join before you can shuffle and bring the first player onto the auction block.
          </p>
          <div class="lobby-progress-pill ${canStartStage ? 'is-ready' : ''}">
            ${canStartStage
              ? `✓ ${joinedTeams.length} Teams Joined — Ready to click "Shuffle First Player 🔀"!`
              : `⏳ ${joinedTeams.length} / 2 Teams Joined (Need ${2 - joinedTeams.length} more)`}
          </div>
        </div>
      </div>
    `;
    return;
  }

  const now = getServerNow();
  const remaining = lot.endsAt - now;
  const isEnded = remaining <= 0;
  const isUrgent = !isEnded && remaining <= 120_000;
  const isLeading = lot.highestBidderId === state.profile.bidderId;
  const inc = getMinIncrement(lot.currentBid);
  const nextMin = getNextMinBid(lot);

  const recentBidsHtml = lot.bids.slice(0, 3).map((b) => `
    <span class="stage-bid-pill ${b.bidderId === state.profile.bidderId ? 'is-mine' : ''}">
      ${escapeHtml(b.bidderName)}: <strong>${formatMoney(b.amount)}</strong>
    </span>
  `).join('') || '<span class="stage-bid-pill">Awaiting opening bid</span>';

  const stageAccent = lot.soldColor || lot.highestBidderColor || 'var(--accent)';
  const auctionedTeam = lot.status === 'sold'
    ? `Auctioned to: ${lot.soldTo}`
    : (lot.bidCount > 0 ? `Leading Bid: ${lot.highestBidderName}` : 'Awaiting Team Bids');

  liveStageEl.innerHTML = `
    <div class="stage-card" style="--stage-accent: ${escapeHtml(stageAccent)}">
      <div class="stage-header-bar">
        <div class="stage-live-tag">
          <span class="pulse-dot" aria-hidden="true"></span>
          <span>ON THE AUCTION BLOCK • PLAYER #${escapeHtml(lot.lotNumber)}</span>
        </div>
        <div class="stage-controls">
          <button type="button" class="primary-btn compact-stage-btn" data-stage-action="force-add" title="Add next player immediately" aria-label="Add next player immediately">+</button>
          <button type="button" class="secondary-btn compact-stage-btn" data-stage-action="undo" title="Undo last bid or sale">Undo ↩</button>
          <button type="button" class="secondary-btn compact-stage-btn" data-stage-action="prev">← Prev</button>
          <button type="button" class="accent-btn compact-stage-btn" data-stage-action="shuffle">Shuffle Next 🔀</button>
        </div>
      </div>

      <div class="stage-grid">
        <div class="stage-photo-col">
          <img src="${escapeHtml(lot.image)}" alt="${escapeHtml(lot.title)}" class="stage-photo">
        </div>

        <div class="stage-info-col">
          <div class="stage-badges">
            <span class="cap-badge ${lot.capped ? 'is-capped' : 'is-uncapped'}">${escapeHtml(lot.cappedLabel || 'Capped')}</span>
            <span class="role-pill">${escapeHtml(lot.category)}</span>
            <span class="role-pill">${escapeHtml(getCountryBadge(lot.country || 'India'))}</span>
          </div>
          <h2 class="stage-player-name">${escapeHtml(lot.title)}</h2>
          ${renderStatsGrid(lot.stats || lot.subtitle)}

          <div class="stage-ticker">
            <span class="stage-ticker-label">Recent Paddles</span>
            <div class="stage-ticker-list">${recentBidsHtml}</div>
          </div>
        </div>

        <div class="stage-bidding-col">
          <div class="bidding-team-top-pill" style="--team-color: ${escapeHtml(stageAccent)}">
            ${escapeHtml(auctionedTeam)}
          </div>
          <div class="stage-bid-readout">
            <div>
              <span class="bid-amount-label">${lot.status === 'sold' ? 'Final Sold Price' : (lot.bidCount > 0 ? 'Current Highest Bid' : 'Base Price')}</span>
              <div class="stage-big-price">${formatMoney(lot.soldAmount || lot.currentBid)}</div>
            </div>
            <div class="timer-box">
              <span class="bid-amount-label">Status</span>
              <div class="stage-timer">
                ${lot.status === 'sold' ? 'SOLD' : 'LIVE'}
              </div>
            </div>
          </div>
          <p class="anti-snipe-note">
            Teams bid live from their Joined Team Rooms. Finalize the hammer below.
          </p>
        </div>
      </div>

      <div class="assign-bar-footer">
        <span class="assign-bar-label">Finalize Hammer:</span>
        <select id="assign-team-select" class="sort-select assign-team-sel" aria-label="Select joined team to assign player">
          ${(() => {
            const joined = [...new Set(
              state.participants
                .filter((p) => p.teamName && p.teamName !== 'Auctioneer')
                .map((p) => p.teamName)
            )];
            if (joined.length === 0) {
              return '<option value="">Waiting for teams to join…</option>';
            }
            const leadingClean = (lot.highestBidderName || '').replace(/\s*\([^)]*\)$/, '');
            return joined.map((t) => `<option value="${escapeHtml(t)}" ${t === leadingClean ? 'selected' : ''}>${escapeHtml(t)}</option>`).join('');
          })()}
        </select>
        ${(() => {
          const isCr = lot.currentBid >= 100;
          const displayVal = isCr ? (lot.currentBid / 100).toFixed(2) : lot.currentBid;
          return `
            <input type="number" id="assign-amount-input" class="search-input assign-amt" value="${displayVal}" min="0.1" step="0.05" aria-label="Bid amount">
            <select id="assign-unit-select" class="sort-select" aria-label="Bid unit">
              <option value="lakhs" ${!isCr ? 'selected' : ''}>Lakhs (L)</option>
              <option value="crores" ${isCr ? 'selected' : ''}>Crores (Cr)</option>
            </select>
          `;
        })()}
        <button type="button" class="primary-btn compact-stage-btn" data-stage-action="assign" ${lot.status === 'sold' || state.participants.filter((p) => p.teamName && p.teamName !== 'Auctioneer').length === 0 ? 'disabled' : ''}>
          ${lot.status === 'sold' ? 'Sold ✓' : 'Move to Team 🔨'}
        </button>
      </div>
    </div>
  `;
}

function getFilteredLots() {
  const now = getServerNow();
  const q = state.searchQuery.trim().toLowerCase();

  const filtered = state.lots.filter((lot) => {
    if (lot.status === 'sold') return false;

    if (state.selectedCategory === 'Watchlist') {
      if (!state.watchlist.has(lot.id)) return false;
    } else if (state.selectedCategory !== 'All' && lot.category !== state.selectedCategory) {
      return false;
    }

    if (q) {
      const haystack = `${lot.lotNumber} ${lot.title} ${lot.subtitle} ${lot.category} ${lot.country || ''} ${lot.stats || ''}`.toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  return filtered.sort((a, b) => {
    if (state.sortBy === 'highest-bid') return b.currentBid - a.currentBid;
    if (state.sortBy === 'most-bids') return b.bidCount - a.bidCount;
    if (state.sortBy === 'lot-number') return Number(a.lotNumber) - Number(b.lotNumber);
    const aEnded = a.endsAt <= now;
    const bEnded = b.endsAt <= now;
    if (aEnded !== bEnded) return aEnded ? 1 : -1;
    return a.endsAt - b.endsAt;
  });
}

function renderCatalog() {
  const lots = getFilteredLots();
  const now = getServerNow();

  if (lots.length === 0) {
    catalogEl.innerHTML = `<div class="empty-state"><p>No cricket players match your current filter.</p></div>`;
    return;
  }

  catalogEl.innerHTML = lots
    .map((lot) => {
      const remaining = lot.endsAt - now;
      const isEnded = remaining <= 0;
      const isUrgent = !isEnded && remaining <= 120_000;
      const isLeading = lot.highestBidderId === state.profile.bidderId;
      const isWatched = state.watchlist.has(lot.id);
      const nextBid = getNextMinBid(lot);

      let statusBadge = `<span class="badge">Live • ${lot.bidCount} ${lot.bidCount === 1 ? 'Bid' : 'Bids'}</span>`;
      if (isEnded) statusBadge = `<span class="badge is-ended">${lot.bidCount > 0 ? 'Sold' : 'Unsold'}</span>`;
      else if (isLeading) statusBadge = `<span class="badge is-leading">Your Team Leads</span>`;
      else if (isUrgent) statusBadge = `<span class="badge is-urgent">Going Once!</span>`;

      return `
        <article class="lot-card ${isLeading ? 'is-leading' : ''}" data-lot-id="${escapeHtml(lot.id)}">
          <div class="lot-media">
            <img src="${escapeHtml(lot.image)}" alt="${escapeHtml(lot.title)}" loading="lazy">
            <div class="lot-badges">
              ${statusBadge}
              <button
                type="button"
                class="watch-btn ${isWatched ? 'is-watched' : ''}"
                data-action="watch"
                data-lot-id="${escapeHtml(lot.id)}"
                aria-label="${isWatched ? 'Remove from shortlist' : 'Add to shortlist'}"
                aria-pressed="${isWatched}"
              >
                ${isWatched ? '★' : '☆'}
              </button>
            </div>
          </div>

          <div class="lot-body">
            <div class="lot-meta-line">
              <span>#${escapeHtml(lot.lotNumber)} • ${escapeHtml(lot.category)}</span>
              <span class="cap-inline">${escapeHtml(getCountryBadge(lot.country || 'India'))}</span>
            </div>
            <h2 class="lot-title">${escapeHtml(lot.title)}</h2>
            ${renderStatsGrid(lot.stats || lot.subtitle, true)}
          </div>

          <div class="lot-footer">
            <div class="bid-summary-row">
              <div>
                <span class="bid-amount-label">${lot.status === 'sold' ? 'Auctioned Price' : (lot.bidCount > 0 ? 'Current Bid' : 'Base Price')}</span>
                <span class="bid-amount-value">${formatMoney(lot.soldAmount || lot.currentBid)}</span>
              </div>
              <div class="timer-box">
                <div class="timer-value">
                  ${lot.status === 'sold' ? 'SOLD' : `${lot.bidCount} ${lot.bidCount === 1 ? 'Bid' : 'Bids'}`}
                </div>
                <div class="reserve-pill ${lot.bidCount > 0 || lot.status === 'sold' ? 'is-met' : ''}">
                  ${lot.status === 'sold' ? `To: ${escapeHtml(lot.soldTo)}` : escapeHtml(lot.highestBidderName)}
                </div>
              </div>
            </div>

            <div class="card-actions">
              <button type="button" class="secondary-btn" data-action="stage" data-lot-id="${escapeHtml(lot.id)}" title="Put player on live auction stage">
                Put on Stage
              </button>
              <button type="button" class="primary-btn" data-action="inspect" data-lot-id="${escapeHtml(lot.id)}">
                Player Profile
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');
}

function renderLotDialog(lot) {
  if (!lot) return;
  const now = getServerNow();
  const remaining = lot.endsAt - now;
  const isEnded = remaining <= 0;
  const isUrgent = !isEnded && remaining <= 120_000;
  const isLeading = lot.highestBidderId === state.profile.bidderId;
  const inc = getMinIncrement(lot.currentBid);
  const nextMin = getNextMinBid(lot);

  lotDialogKicker.textContent = `PLAYER #${lot.lotNumber} • ${lot.category.toUpperCase()} • ${(lot.country || 'INDIA').toUpperCase()}`;
  lotDialogTitle.textContent = lot.title;

  const historyHtml = lot.bids.length
    ? lot.bids
        .map(
          (b) => `
          <li class="bid-history-item ${b.bidderId === state.profile.bidderId ? 'is-mine' : ''}">
            <div>
              <span class="bid-history-bidder">${escapeHtml(b.bidderName)}</span>
              <span class="bid-history-time">${formatRelativeTime(b.timestamp)}</span>
            </div>
            <span class="bid-history-amount">${formatMoney(b.amount)}</span>
          </li>
        `
        )
        .join('')
    : `<li class="bid-history-item"><span>No franchise has raised a paddle yet. Open at base price!</span></li>`;

  lotDialogBody.innerHTML = `
    <div class="detail-media-col">
      <div class="detail-image-wrap">
        <img src="${escapeHtml(lot.image)}" alt="${escapeHtml(lot.title)}">
      </div>
      <div class="dossier-card">
        <h2>Scouting Dossier &amp; Career Stats</h2>
        <p>${escapeHtml(lot.subtitle)}</p>
        ${renderStatsGrid(lot.stats || 'Verified IPL Pool')}
        <p style="margin-block-start: 0.75rem;"><strong>Status:</strong> ${escapeHtml(lot.condition)}</p>
        <p><strong>Base Price:</strong> ${formatMoney(lot.startingBid)}</p>
      </div>
    </div>

    <div class="detail-bid-col">
      <div class="live-bid-panel">
        <div class="panel-top-stats">
          <div>
            <span class="bid-amount-label">${lot.status === 'sold' ? 'Auctioned Price' : (lot.bidCount > 0 ? 'Current Highest Bid' : 'Base Price')}</span>
            <div class="big-price">${formatMoney(lot.soldAmount || lot.currentBid)}</div>
            <span class="reserve-pill ${lot.bidCount > 0 || lot.status === 'sold' ? 'is-met' : ''}">
              ${lot.status === 'sold' ? `Auctioned to ${escapeHtml(lot.soldTo)}` : (lot.bidCount > 0 ? `Held by ${escapeHtml(lot.highestBidderName)}` : 'Awaiting Opening Paddle')}
            </span>
          </div>
          <div class="timer-box">
            <span class="bid-amount-label">Status</span>
            <div class="timer-value">
              ${lot.status === 'sold' ? 'SOLD' : 'LIVE'}
            </div>
          </div>
        </div>
      </div>

      <div class="bid-history-wrap">
        <div class="bid-history-header">
          <span>Franchise Bid Log</span>
          <span>${lot.bidCount} ${lot.bidCount === 1 ? 'Bid' : 'Bids'}</span>
        </div>
        <ul class="bid-history-list">${historyHtml}</ul>
      </div>
    </div>
  `;

  document.getElementById('modal-custom-bid-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = Number(document.getElementById('custom-bid-input').value);
    await submitBid(lot.id, amount);
  });
}

async function submitBid(lotId, amount) {
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/bid`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lotId,
        amount,
        bidderId: state.profile.bidderId,
        bidderName: getDisplayBidderName()
      })
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || 'Could not place bid.', 'outbid');
      return;
    }
    showToast(`Paddle raised at ${formatMoney(amount)} for ${data.lot.title}!`, 'success');
  } catch {
    showToast('Network error while placing bid.', 'outbid');
  }
}

function switchToRoom(room) {
  state.roomCode = room.code;
  state.roomName = room.name;
  state.purseLakhs = room.purseLakhs || 10000;
  state.featuredLotId = room.featuredLotId || null;
  state.participants = room.participants || [];
  state.lots = room.lots || [];
  localStorage.setItem('apl_room_code', room.code);
  const nextUrl = new URL(location.href);
  nextUrl.searchParams.set('room', room.code);
  history.replaceState({}, '', nextUrl);

  renderRoomHeader();
  renderMetrics();
  renderLiveStage();
  renderSidebar();
  renderCatalog();
  connectWebSocket();
}

function updateLotInState(updatedLot, animateBid = false) {
  const idx = state.lots.findIndex((l) => l.id === updatedLot.id);
  const prevBid = idx >= 0 ? state.lots[idx].currentBid : null;
  if (idx >= 0) state.lots[idx] = updatedLot;
  else state.lots.unshift(updatedLot);
  renderMetrics();
  renderLiveStage();
  renderSidebar();
  renderCatalog();
  if (animateBid && prevBid !== updatedLot.currentBid) {
    document.querySelector('.stage-big-price')?.classList.add('is-bid-updating');
    document.querySelector(`.lot-card[data-lot-id="${updatedLot.id}"] .bid-amount-value`)?.classList.add('is-bid-updating');
  }
  if (state.activeLotId === updatedLot.id && lotDialog.open) {
    renderLotDialog(updatedLot);
  }
}

function renderNetworkUrls() {
  networkUrlList.innerHTML = state.networkUrls
    .map(
      (url) => `
      <li class="url-item">
        <span>${escapeHtml(url)}/auction.html?room=${escapeHtml(state.roomCode)}</span>
        <button type="button" class="secondary-btn" data-copy-url="${escapeHtml(`${url}/auction.html?room=${state.roomCode}`)}">Copy</button>
      </li>
    `
    )
    .join('');
}

// Live stage interactions (no timer interval needed)

openTeamsModalBtn?.addEventListener('click', () => {
  renderTeamsModal();
  teamsSquadsDialog?.showModal();
});

const leaveRoomDialog = document.getElementById('leave-room-dialog');
document.querySelectorAll('header a[href="/"]').forEach((link) => {
  link.addEventListener('click', (e) => {
    if (leaveRoomDialog) {
      e.preventDefault();
      leaveRoomDialog.showModal();
    }
  });
});

// === CATALOG & OTHER CONTROLS ===
categoryTabsEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-category]');
  if (!btn) return;
  state.selectedCategory = btn.dataset.category;
  for (const tab of categoryTabsEl.querySelectorAll('.tab-btn')) {
    const active = tab === btn;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }
  renderCatalog();
});

searchInputEl?.addEventListener('input', (e) => {
  state.searchQuery = e.target.value;
  renderCatalog();
});

sortSelectEl?.addEventListener('change', (e) => {
  state.sortBy = e.target.value;
  renderCatalog();
});

async function setStageLot(lotId) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/stage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ lotId })
  });
  const data = await res.json();
  if (!res.ok) showToast(data.error || 'Cannot put player on stage yet.', 'outbid');
}

liveStageEl?.addEventListener('click', async (e) => {
  const bidBtn = e.target.closest('[data-stage-bid]');
  if (bidBtn) {
    const lot = getFeaturedLot();
    if (lot) await submitBid(lot.id, Number(bidBtn.dataset.stageBid));
    return;
  }

  const navBtn = e.target.closest('[data-stage-action]');
  if (navBtn && state.lots.length > 0) {
    const action = navBtn.dataset.stageAction;
    const current = getFeaturedLot();

    if (action === 'undo' && current) {
      const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/undo`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lotId: current.id })
      });
      const data = await res.json();
      if (!res.ok) showToast(data.error || 'Nothing to undo.', 'outbid');
      else showToast(`Undid last action on ${data.lot.title}.`, 'info');
      return;
    }

    if (action === 'force-add') {
      const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ random: true, force: true })
      });
      const data = await res.json();
      if (!res.ok) showToast(data.error || 'No players available.', 'outbid');
      return;
    }

    if (action === 'shuffle') {
      const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/stage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ random: true })
      });
      const data = await res.json();
      if (!res.ok) showToast(data.error || 'At least 2 teams must join first.', 'outbid');
      return;
    }

    if (action === 'assign' && current) {
      const teamName = document.getElementById('assign-team-select')?.value;
      if (!teamName) {
        showToast('Wait for a team to join the room first.', 'outbid');
        return;
      }
      const rawVal = Number(document.getElementById('assign-amount-input')?.value);
      const unit = document.getElementById('assign-unit-select')?.value || 'lakhs';
      const amount = unit === 'crores' ? Math.round(rawVal * 100) : Math.round(rawVal);
      const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/assign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lotId: current.id, teamName, amount })
      });
      const data = await res.json();
      if (!res.ok) showToast(data.error || 'Could not assign player.', 'outbid');
      else showToast(`${data.lot.title} sold to ${teamName} for ${formatMoney(data.lot.soldAmount)}!`, 'success');
      return;
    }

    const idx = Math.max(0, state.lots.findIndex((l) => l.id === current?.id));
    const nextIdx = (idx - 1 + state.lots.length) % state.lots.length;
    await setStageLot(state.lots[nextIdx].id);
  }
});

catalogEl.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;
  const { action, lotId } = btn.dataset;

  if (action === 'stage') {
    await setStageLot(lotId);
    liveStageEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return;
  }

  if (action === 'watch') {
    if (state.watchlist.has(lotId)) state.watchlist.delete(lotId);
    else state.watchlist.add(lotId);
    localStorage.setItem('apl_watchlist', JSON.stringify([...state.watchlist]));
    renderCatalog();
    return;
  }

  if (action === 'inspect') {
    const lot = state.lots.find((l) => l.id === lotId);
    if (!lot) return;
    state.activeLotId = lotId;
    renderLotDialog(lot);
    lotDialog.showModal();
    return;
  }

  if (action === 'quick-bid') {
    await submitBid(lotId, Number(btn.dataset.amount));
  }
});

lotDialogBody.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-modal-bid]');
  if (!btn || !state.activeLotId) return;
  await submitBid(state.activeLotId, Number(btn.dataset.modalBid));
});

profileForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  if (!profileForm.checkValidity()) {
    profileForm.reportValidity();
    return;
  }
  saveProfile(
    document.getElementById('bidder-name-input').value,
    document.getElementById('bidder-username-input').value
  );
  profileDialog.close();
  renderCatalog();
  showToast(`Paddle updated to ${getDisplayBidderName()}.`, 'success');
});

syncStatusBtn.addEventListener('click', () => {
  renderNetworkUrls();
  syncDialog.showModal();
});

networkUrlList.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-copy-url]');
  if (!btn) return;
  try {
    await navigator.clipboard.writeText(btn.dataset.copyUrl);
    btn.textContent = 'Copied!';
    setTimeout(() => {
      btn.textContent = 'Copy';
    }, 1500);
  } catch {
    showToast(btn.dataset.copyUrl);
  }
});

resetDemoBtn.addEventListener('click', async () => {
  await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/reset`, { method: 'POST' });
  syncDialog.close();
  showToast('Room timers reset across all devices.', 'info');
});

document.getElementById('open-consign-btn')?.addEventListener('click', () => {
  consignForm.reset();
  consignDialog.showModal();
});

consignForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!consignForm.checkValidity()) {
    consignForm.reportValidity();
    return;
  }

  const payload = {
    title: document.getElementById('consign-title').value,
    category: document.getElementById('consign-category').value,
    country: document.getElementById('consign-country').value,
    startingBid: Number(document.getElementById('consign-starting-bid').value),
    capped: document.getElementById('consign-capped')?.value !== 'false',
    stats: document.getElementById('consign-subtitle').value,
    putOnStage: Boolean(document.getElementById('consign-put-stage')?.checked)
  };

  const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/lots`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Could not nominate player.', 'outbid');
    return;
  }
  consignDialog.close();
  showToast(`${data.lot.title} added to room ${state.roomCode}!`, 'success');
});

// WebSocket Real-Time Room Connection
function connectWebSocket() {
  if (state.ws) {
    state.ws.onclose = null;
    state.ws.close();
  }
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}?room=${encodeURIComponent(state.roomCode)}`);
  state.ws = ws;

  ws.addEventListener('open', () => {
    syncStatusBtn.classList.add('is-online');
  });

  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.serverNow) {
      state.serverOffsetMs = msg.serverNow - Date.now();
    }

    switch (msg.type) {
      case 'init': {
        const { room, activeConnections, networkUrls } = msg.payload;
        state.roomCode = room.code;
        state.roomName = room.name;
        state.purseLakhs = room.purseLakhs || 10000;
        state.featuredLotId = room.featuredLotId || null;
        state.participants = room.participants || [];
        state.lots = room.lots || [];
        state.activeConnections = activeConnections;
        state.networkUrls = networkUrls || [];
        renderRoomHeader();
        renderPresence();
        renderMetrics();
        renderLiveStage();
        renderSidebar();
        renderCatalog();
        break;
      }

      case 'stage:update':
        state.featuredLotId = msg.payload.featuredLotId;
        if (msg.payload.lot) {
          const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
          if (idx >= 0) state.lots[idx] = msg.payload.lot;
        }
        renderLiveStage();
        renderCatalog();
        break;

      case 'lot:sold': {
        const { lot, featuredLotId, participants } = msg.payload;
        state.featuredLotId = featuredLotId || state.featuredLotId;
        state.participants = participants || state.participants;
        updateLotInState(lot);
        renderRoomHeader();
        showToast(`${lot.title} SOLD to ${lot.soldTo} for ${formatMoney(lot.soldAmount)}!`, 'success');
        break;
      }

      case 'presence:update':
        state.activeConnections = msg.payload.activeConnections;
        renderPresence();
        break;

      case 'room:participants':
        state.participants = msg.payload.participants || [];
        renderRoomHeader();
        renderLiveStage();
        renderSidebar();
        break;

      case 'lot:updated': {
        const { lot, previousHighestBidderId, latestBid, purseWarning } = msg.payload;
        updateLotInState(lot, true);
        showTopBidBanner(latestBid.bidderName, latestBid.amount, lot.title, latestBid.teamColor);
        if (previousHighestBidderId === state.profile.bidderId && latestBid.bidderId !== state.profile.bidderId) {
          showToast(`Outbid on ${lot.title}! ${latestBid.bidderName} bid ${formatMoney(latestBid.amount)}.`, 'outbid');
        } else {
          showToast(`${latestBid.bidderName} bid ${formatMoney(latestBid.amount)} on ${lot.title}.`, 'success');
        }
        if (purseWarning) {
          showToast(purseWarning.message, 'outbid');
        }
        break;
      }

      case 'lot:undone': {
        const { lot, featuredLotId } = msg.payload;
        state.featuredLotId = featuredLotId || state.featuredLotId;
        updateLotInState(lot, true);
        showToast(`Undid last action on ${lot.title}.`, 'info');
        break;
      }

      case 'lot:created':
        updateLotInState(msg.payload.lot);
        showToast(`New player added: ${msg.payload.lot.title}`, 'info');
        break;

      case 'lots:reset':
        state.lots = msg.payload.lots;
        renderMetrics();
        renderCatalog();
        if (lotDialog.open && state.activeLotId) {
          const current = state.lots.find((l) => l.id === state.activeLotId);
          if (current) renderLotDialog(current);
        }
        break;
    }
  });

  ws.addEventListener('close', () => {
    syncStatusBtn.classList.remove('is-online');
    setTimeout(connectWebSocket, 2000);
  });
}

async function hydrateFromRest() {
  try {
    localStorage.setItem('apl_room_code', state.roomCode);
    const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}`);
    if (!res.ok) return;
    const data = await res.json();
    if (data.serverNow) state.serverOffsetMs = data.serverNow - Date.now();
    const r = data.room;
    state.roomCode = r.code;
    state.roomName = r.name;
    state.purseLakhs = r.purseLakhs || 10000;
    state.featuredLotId = r.featuredLotId || null;
    state.participants = r.participants || [];
    state.lots = r.lots || [];
    state.networkUrls = data.networkUrls || [];
    renderRoomHeader();
    renderMetrics();
    renderLiveStage();
    renderSidebar();
    renderCatalog();
  } catch {
    // WebSocket init will still hydrate
  }
}

setupDialogBehavior();
setupFormAriaSync();
renderProfileBadge();
hydrateFromRest();
connectWebSocket();

// Ensure Auctioneer room stays synced on tab focus as well
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') hydrateFromRest();
});
