const urlParams = new URLSearchParams(location.search);
const roomCode = (urlParams.get('room') || localStorage.getItem('apl_room_code') || 'APL-MAIN').toUpperCase();

const COUNTRY_FLAGS = {
  India: '🇮🇳',
  Australia: '🇦🇺',
  England: '🏴󠁧󠁢󠁥󠁮󠁧󠁿',
  'South Africa': '🇿🇦',
  'New Zealand': '🇳🇿',
  'West Indies': '🌴',
  Afghanistan: '🇦🇫',
  'Sri Lanka': '🇱🇰',
  Bangladesh: '🇧🇩',
  Pakistan: '🇵🇰',
  Zimbabwe: '🇿🇼',
  Ireland: '🇮🇪'
};

function getCountryBadge(country = 'India') {
  const flag = COUNTRY_FLAGS[country] || '🏳️';
  const isForeign = country !== 'India';
  return isForeign ? `✈️ ${flag} ${country}` : `${flag} ${country}`;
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

function loadProfile() {
  try {
    const tabSaved = JSON.parse(sessionStorage.getItem('apl_tab_profile') || 'null');
    if (tabSaved && tabSaved.bidderId && tabSaved.teamName && tabSaved.username) return tabSaved;
    const saved = JSON.parse(localStorage.getItem('apl_profile_v2') || 'null');
    if (saved && saved.bidderId && saved.teamName && saved.username) return saved;
  } catch {
    // ignore
  }
  return {
    bidderId: `user-${Date.now().toString(36)}`,
    teamName: 'Mumbai Titans',
    username: 'Manager'
  };
}

const state = {
  roomCode,
  roomName: 'APL Auction Room',
  purseLakhs: 10000,
  featuredLotId: null,
  participants: [],
  lots: [],
  activeConnections: 1,
  serverOffsetMs: 0,
  profile: loadProfile(),
  substitutions: new Set(JSON.parse(localStorage.getItem(`apl_subs_${roomCode}`) || '[]')),
  ws: null
};

// Theme
const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIcon = document.getElementById('theme-icon');
function applyTheme(t) {
  document.documentElement.dataset.theme = t;
  localStorage.setItem('apl_theme', t);
  if (themeIcon) themeIcon.textContent = t === 'dark' ? '☀️' : '🌙';
}
applyTheme(localStorage.getItem('apl_theme') || (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
themeToggleBtn?.addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'));

function getServerNow() { return Date.now() + state.serverOffsetMs; }
function getMinIncrement(b) {
  if (b < 100) return 10;
  if (b < 500) return 25;
  if (b < 1500) return 50;
  return 100;
}
function getNextMinBid(lot) { return lot.bidCount === 0 ? lot.startingBid : lot.currentBid + getMinIncrement(lot.currentBid); }
function formatMoney(l) { return Number(l) >= 100 ? `₹${(Number(l) / 100).toFixed(2)} Cr` : `₹${Number(l)} L`; }
function escapeHtml(s) {
  return String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

function showTopBidBanner(teamName, amount, playerTitle) {
  const banner = document.getElementById('top-bid-banner');
  if (!banner) return;
  banner.hidden = false;
  banner.innerHTML = `
    <span class="top-bid-dot" aria-hidden="true"></span>
    <span><strong>${escapeHtml(stripUser(teamName))}</strong> bid <strong>${formatMoney(amount)}</strong> on <strong>${escapeHtml(playerTitle)}</strong></span>
  `;
  banner.classList.remove('is-animating');
  void banner.offsetWidth;
  banner.classList.add('is-animating');
}

function showToast(msg, variant = 'info') {
  const el = document.createElement('div');
  el.className = `toast is-${variant}`;
  el.textContent = msg;
  document.getElementById('toast-region').append(el);
  setTimeout(() => el.remove(), 4500);
}

function isMyTeamLot(lot) {
  const myTeam = state.profile.teamName.trim().toLowerCase();
  if (lot.status === 'sold' && lot.soldTo) {
    return stripUser(lot.soldTo).toLowerCase() === myTeam;
  }
  const cleanLeader = stripUser(lot.highestBidderName || '').toLowerCase();
  return lot.highestBidderId === state.profile.bidderId || (myTeam && cleanLeader === myTeam);
}

function getMyRemainingPurse(excludeLotId = null) {
  const spent = state.lots
    .filter((l) => l.id !== excludeLotId && isMyTeamLot(l))
    .reduce((sum, l) => sum + (l.status === 'sold' ? (l.soldAmount || l.currentBid) : l.currentBid), 0);
  return Math.max(0, state.purseLakhs - spent);
}

function getTeamSpendMap() {
  const map = new Map();
  for (const p of state.participants) {
    if (p.teamName && p.teamName !== 'Auctioneer') {
      map.set(p.teamName, { spent: 0, count: 0, username: p.username });
    }
  }
  for (const lot of state.lots) {
    const team = lot.status === 'sold' ? lot.soldTo : (lot.bidCount > 0 ? lot.highestBidderName : null);
    if (team && team !== 'Awaiting Paddle') {
      const cleanTeam = team.replace(/\s*\([^)]*\)$/, '');
      const entry = map.get(cleanTeam) || { spent: 0, count: 0, username: '' };
      entry.spent += lot.status === 'sold' ? (lot.soldAmount || lot.currentBid) : lot.currentBid;
      entry.count += 1;
      map.set(cleanTeam, entry);
    }
  }
  return map;
}

function stripUser(name = '') {
  return String(name).replace(/\s*\([^)]*\)$/, '').trim();
}

function renderTeamDashboard() {
  document.getElementById('team-header-name').textContent = state.profile.teamName.toUpperCase();
  document.getElementById('team-room-subtitle').textContent = state.roomName;
  document.getElementById('active-room-code').textContent = state.roomCode;
  document.getElementById('your-team-title').textContent = state.profile.teamName;
  document.getElementById('device-count').textContent = `${state.activeConnections} online`;

  const myLots = state.lots.filter(isMyTeamLot);
  const spent = myLots.reduce((sum, l) => sum + (l.status === 'sold' ? (l.soldAmount || l.currentBid) : l.currentBid), 0);
  const remaining = Math.max(0, state.purseLakhs - spent);

  document.getElementById('your-remaining-purse').textContent = formatMoney(remaining);
  document.getElementById('your-spent-purse').textContent = formatMoney(spent);
  document.getElementById('your-squad-count').textContent = `${myLots.length} / 25`;

  const batsmen = myLots.filter((l) => ['Batsmen', 'Marquee', 'Wicketkeepers'].includes(l.category)).length;
  const keepers = myLots.filter((l) => l.category === 'Wicketkeepers').length;
  const bowlers = myLots.filter((l) => ['Fast Bowlers', 'Spinners'].includes(l.category)).length;
  const allRounders = myLots.filter((l) => l.category === 'All-Rounders').length;
  const foreignCount = myLots.filter((l) => l.country && l.country !== 'India').length;
  const subsCount = myLots.filter((l) => state.substitutions.has(l.id)).length;

  const reqs = [
    { label: 'Batsmen (Min 6)', count: batsmen, target: 6, mode: 'min' },
    { label: 'Bowlers (Min 6)', count: bowlers, target: 6, mode: 'min' },
    { label: 'All-Rounders (Min 4)', count: allRounders, target: 4, mode: 'min' },
    { label: 'Wicketkeepers (Min 2)', count: keepers, target: 2, mode: 'min' },
    { label: 'Foreign ✈️ (Max 8)', count: foreignCount, target: 8, mode: 'max' },
    { label: 'Substitutions (Max 4)', count: subsCount, target: 4, mode: 'max' }
  ];

  document.getElementById('requirements-grid').innerHTML = reqs.map((r) => {
    const ok = r.mode === 'min' ? r.count >= r.target : r.count <= r.target;
    const note = r.mode === 'min'
      ? (r.count >= r.target ? '✓ Min Requirement Met' : `Min ${r.target} req • Need ${r.target - r.count}`)
      : `Max ${r.target} • ${r.target - r.count} left`;
    return `
      <div class="req-card ${ok && r.mode === 'min' ? 'is-met' : (r.mode === 'min' ? 'is-needed' : '')}">
        <span class="req-label">${r.label}</span>
        <strong class="req-count">${r.count} / ${r.target}</strong>
        <span class="req-note">${note}</span>
      </div>
    `;
  }).join('');

  document.getElementById('subs-counter').textContent = `${subsCount} / 4 Substitutions Selected`;
  const grid = document.getElementById('your-players-grid');
  grid.innerHTML = myLots.length
    ? myLots.map((lot) => {
        const isSub = state.substitutions.has(lot.id);
        return `
          <article class="lot-card ${isSub ? 'is-leading' : ''}">
            <div class="lot-media">
              <img src="${escapeHtml(lot.image)}" alt="${escapeHtml(lot.title)}" loading="lazy">
              <div class="lot-badges">
                <span class="badge ${lot.status === 'sold' ? 'is-leading' : ''}">${lot.status === 'sold' ? 'SOLD' : 'LEADING'}</span>
                <span class="badge">${getCountryBadge(lot.country)}</span>
              </div>
            </div>
            <div class="lot-body">
              <div class="lot-meta-line">
                <span>${escapeHtml(lot.category)}</span>
                <span>${formatMoney(lot.soldAmount || lot.currentBid)}</span>
              </div>
              <h3 class="lot-title">${escapeHtml(lot.title)}</h3>
              ${renderStatsGrid(lot.stats || lot.subtitle, true)}
            </div>
            <div class="lot-footer">
              <button type="button" class="${isSub ? 'primary-btn' : 'secondary-btn'}" data-toggle-sub="${escapeHtml(lot.id)}">
                ${isSub ? '★ Impact Substitution' : 'Mark as Substitution'}
              </button>
            </div>
          </article>
        `;
      }).join('')
    : '<div class="empty-state"><p>Your franchise has not acquired or led on any players yet. Raise your paddle on the live player above!</p></div>';
}

function renderLiveStage() {
  const lot = state.featuredLotId ? state.lots.find((l) => l.id === state.featuredLotId) : null;
  const stageEl = document.getElementById('team-live-stage');
  if (!lot) {
    const teamCount = state.participants.filter((p) => p.teamName && p.teamName !== 'Auctioneer').length;
    stageEl.innerHTML = `
      <div class="stage-card stage-lobby-card">
        <div class="stage-header-bar">
          <div class="stage-live-tag">
            <span class="pulse-dot" aria-hidden="true"></span>
            <span>PRE-AUCTION LOBBY • ROOM ${escapeHtml(state.roomCode)}</span>
          </div>
          <span class="cap-badge is-capped">${teamCount} Teams Joined</span>
        </div>
        <div class="stage-lobby-body">
          <h2>Waiting for Auctioneer to Start the First Player</h2>
          <p>
            Your franchise is connected! Once at least <strong>2 teams</strong> have joined and the Auctioneer clicks <strong>Shuffle First Player</strong>, the live player will appear here automatically.
          </p>
        </div>
      </div>
    `;
    return;
  }

  const isSold = lot.status === 'sold';
  const isLeading = lot.highestBidderId === state.profile.bidderId;
  const nextMin = getNextMinBid(lot);
  const myRemaining = getMyRemainingPurse(lot.id);
  const exceedsPurse = !isSold && !isLeading && nextMin > myRemaining;

  const teamPillText = lot.status === 'sold'
    ? `Auctioned to: ${stripUser(lot.soldTo)}`
    : (lot.bidCount > 0 ? `Bidding Team: ${stripUser(lot.highestBidderName)}` : 'Awaiting Team Bids');

  stageEl.innerHTML = `
    <div class="stage-card">
      <div class="stage-header-bar">
        <div class="stage-live-tag">
          <span class="pulse-dot" aria-hidden="true"></span>
          <span>LIVE IN AUCTIONEER ROOM • PLAYER #${escapeHtml(lot.lotNumber)}</span>
        </div>
        <span class="cap-badge ${lot.capped ? 'is-capped' : 'is-uncapped'}">${escapeHtml(lot.cappedLabel || 'Capped')}</span>
      </div>

      <div class="stage-grid">
        <div class="stage-photo-col">
          <img src="${escapeHtml(lot.image)}" alt="${escapeHtml(lot.title)}" class="stage-photo">
        </div>
        <div class="stage-info-col">
          <div class="stage-badges">
            <span class="role-pill">${getCountryBadge(lot.country)}</span>
            <span class="role-pill">${escapeHtml(lot.category)}</span>
          </div>
          <h2 class="stage-player-name">${escapeHtml(lot.title)}</h2>
          ${renderStatsGrid(lot.stats || lot.subtitle)}
          <p class="stage-stats" style="margin-block-start: 0.65rem;">Base Price: <strong>${formatMoney(lot.startingBid)}</strong></p>
        </div>
        <div class="stage-bidding-col">
          <div class="bidding-team-top-pill">
            ${escapeHtml(teamPillText)}
          </div>
          <div class="stage-bid-readout">
            <div>
              <span class="bid-amount-label">${lot.status === 'sold' ? 'Sold Price' : (lot.bidCount > 0 ? 'Current Highest Bid' : 'Opening Bid')}</span>
              <div class="stage-big-price">${formatMoney(lot.currentBid)}</div>
            </div>
            <div class="timer-box">
              <span class="bid-amount-label">Status</span>
              <div class="stage-timer">
                ${lot.status === 'sold' ? 'SOLD!' : 'LIVE'}
              </div>
            </div>
          </div>

          <div class="stage-bid-plus-row">
            <button type="button" class="primary-btn stage-bid-btn" data-bid="${nextMin}" ${isSold || isLeading || exceedsPurse ? 'disabled' : ''}>
              ${isSold ? 'Sold' : isLeading ? 'You Lead' : exceedsPurse ? 'Purse Limit Reached' : `Bid ${formatMoney(nextMin)}`}
            </button>
            <button type="button" class="secondary-btn plus-bid-btn" data-open-manual-bid="1" aria-label="Enter manual bid amount" title="Enter manual bid amount" ${isSold || isLeading || exceedsPurse ? 'disabled' : ''}>
              +
            </button>
          </div>
          ${exceedsPurse ? `<p class="anti-snipe-note" style="color: var(--urgent); font-weight: 600;">⚠️ Insufficient Purse: You have ${formatMoney(myRemaining)} remaining (next bid requires ${formatMoney(nextMin)}).</p>` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderSidebarAndCompleted() {
  const soldLots = state.lots.filter((l) => l.status === 'sold');
  document.getElementById('completed-count').textContent = `${soldLots.length} Sold`;
  document.getElementById('completed-tbody').innerHTML = soldLots.length
    ? soldLots.map((l) => `
      <tr>
        <td class="player-name-cell">
          <div class="player-cell-flex">
            <img src="${escapeHtml(l.image)}" alt="${escapeHtml(l.title)}" class="player-thumb">
            <span>${escapeHtml(l.title)}</span>
          </div>
        </td>
        <td>${getCountryBadge(l.country)}</td>
        <td><span class="role-pill">${escapeHtml(l.category)}</span></td>
        <td><strong>${escapeHtml(l.soldTo)}</strong></td>
        <td class="num-cell"><strong>${formatMoney(l.soldAmount || l.currentBid)}</strong></td>
      </tr>
    `).join('')
    : '<tr><td colspan="5" style="text-align:center; padding: 1.5rem; color: var(--ink-muted);">No players completed/sold yet.</td></tr>';

  const teamMap = getTeamSpendMap();
  const entries = [...teamMap.entries()].sort((a, b) => b[1].spent - a[1].spent);
  document.getElementById('all-teams-list').innerHTML = entries.length
    ? entries.map(([team, info]) => {
        const rem = Math.max(0, state.purseLakhs - info.spent);
        const pct = Math.min(100, Math.round((rem / state.purseLakhs) * 100));
        return `
          <li class="purse-item">
            <div class="purse-row">
              <strong>${escapeHtml(team)}</strong>
              <span class="purse-rem">${formatMoney(rem)} left</span>
            </div>
            <div class="purse-bar"><span style="inline-size: ${pct}%"></span></div>
            <div class="purse-meta">${info.count} players • Bid Total: ${formatMoney(info.spent)}</div>
          </li>
        `;
      }).join('')
    : '<li class="feed-empty">Waiting for teams to bid…</li>';

  const allBids = [];
  for (const l of state.lots) {
    for (const b of l.bids || []) allBids.push({ ...b, playerTitle: l.title, lotNumber: l.lotNumber });
  }
  allBids.sort((a, b) => b.timestamp - a.timestamp);
  document.getElementById('live-bid-feed').innerHTML = allBids.slice(0, 10).map((b) => `
    <li class="sidebar-feed-item ${b.bidderId === state.profile.bidderId ? 'is-mine' : ''}">
      <div class="feed-top"><strong>${escapeHtml(stripUser(b.bidderName))}</strong><span class="feed-amount">${formatMoney(b.amount)}</span></div>
      <div class="feed-sub"><span>#${escapeHtml(b.lotNumber)} ${escapeHtml(b.playerTitle)}</span></div>
    </li>
  `).join('') || '<li class="feed-empty">No bids yet.</li>';
}

function renderAll() {
  renderTeamDashboard();
  renderLiveStage();
  renderSidebarAndCompleted();
}

async function placeBid(lotId, amount) {
  const res = await fetch(`/api/rooms/${encodeURIComponent(state.roomCode)}/bid`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lotId,
      amount,
      bidderId: state.profile.bidderId,
      bidderName: `${state.profile.teamName} (${state.profile.username})`,
      teamColor: state.profile.teamColor || '#1d4ed8'
    })
  });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Bid rejected.', 'outbid');
    return;
  }
  // Instant optimistic update on bidder's own screen before WebSocket frame arrives
  if (data.lot) {
    const idx = state.lots.findIndex((l) => l.id === data.lot.id);
    if (idx >= 0) state.lots[idx] = data.lot;
    renderAll();
    document.querySelector('#team-live-stage .stage-big-price')?.classList.add('is-bid-updating');
  }
  showToast(`Bid of ${formatMoney(amount)} placed!`, 'success');
}

const manualBidDialog = document.getElementById('manual-bid-dialog');
const manualBidForm = document.getElementById('manual-bid-form');
const manualBidAmountInput = document.getElementById('manual-bid-amount');
const manualBidUnitSelect = document.getElementById('manual-bid-unit');
const manualBidMinHint = document.getElementById('manual-bid-min-hint');

document.getElementById('team-live-stage').addEventListener('click', async (e) => {
  const openBtn = e.target.closest('[data-open-manual-bid]');
  if (openBtn) {
    const lot = state.lots.find((l) => l.id === state.featuredLotId) || state.lots[0];
    if (!lot) return;
    const minReq = getNextMinBid(lot);
    const isCr = minReq >= 100;
    manualBidUnitSelect.value = isCr ? 'crores' : 'lakhs';
    manualBidAmountInput.value = isCr ? (minReq / 100).toFixed(2) : minReq;
    manualBidMinHint.textContent = `Minimum required bid: ${formatMoney(minReq)} (${minReq} Lakhs)`;
    manualBidDialog.showModal();
    return;
  }

  const btn = e.target.closest('[data-bid]');
  if (!btn) return;
  const lot = state.lots.find((l) => l.id === state.featuredLotId) || state.lots[0];
  if (lot) await placeBid(lot.id, Number(btn.dataset.bid));
});

manualBidForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const lot = state.lots.find((l) => l.id === state.featuredLotId) || state.lots[0];
  if (!lot) return;

  const rawVal = Number(manualBidAmountInput.value);
  const unit = manualBidUnitSelect.value;
  const amountLakhs = unit === 'crores' ? Math.round(rawVal * 100) : Math.round(rawVal);
  const minReq = getNextMinBid(lot);
  const myRemaining = getMyRemainingPurse(lot.id);

  if (!Number.isFinite(amountLakhs) || amountLakhs < minReq) {
    alert(`Invalid bid! Amount must be at least ${formatMoney(minReq)} (${minReq} Lakhs).`);
    return;
  }
  if (amountLakhs > state.purseLakhs) {
    const msg = `Purse Cap Exceeded! Maximum allowed purse is ${formatMoney(state.purseLakhs)}.`;
    alert(msg);
    showToast(msg, 'outbid');
    return;
  }
  if (amountLakhs > myRemaining) {
    const msg = `Insufficient Purse! You only have ${formatMoney(myRemaining)} remaining.`;
    alert(msg);
    showToast(msg, 'outbid');
    return;
  }

  manualBidDialog.close();
  await placeBid(lot.id, amountLakhs);
});

document.getElementById('your-players-grid').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-toggle-sub]');
  if (!btn) return;
  const id = btn.dataset.toggleSub;
  if (state.substitutions.has(id)) {
    state.substitutions.delete(id);
  } else if (state.substitutions.size >= 4) {
    showToast('Maximum 4 Impact Substitutions allowed.', 'outbid');
    return;
  } else {
    state.substitutions.add(id);
  }
  localStorage.setItem(`apl_subs_${state.roomCode}`, JSON.stringify([...state.substitutions]));
  renderTeamDashboard();
});

function renderTeamsModal() {
  const body = document.getElementById('teams-squads-body');
  if (!body) return;
  const teamsMap = new Map();
  for (const p of state.participants) {
    if (p.teamName && p.teamName !== 'Auctioneer') {
      teamsMap.set(p.teamName, { teamName: p.teamName, color: p.teamColor || '#1d4ed8', players: [] });
    }
  }
  for (const lot of state.lots) {
    const owner = lot.status === 'sold' ? stripUser(lot.soldTo) : (lot.bidCount > 0 ? stripUser(lot.highestBidderName) : null);
    if (owner && owner !== 'Awaiting Paddle') {
      if (!teamsMap.has(owner)) {
        teamsMap.set(owner, { teamName: owner, color: lot.soldColor || lot.highestBidderColor || '#1d4ed8', players: [] });
      }
      teamsMap.get(owner).players.push(lot);
    }
  }
  const teams = [...teamsMap.values()];
  if (teams.length === 0) {
    body.innerHTML = '<div class="empty-state"><p>No teams have joined or placed bids yet.</p></div>';
    return;
  }
  body.innerHTML = teams.map((t) => {
    const spent = t.players.reduce((s, l) => s + (l.status === 'sold' ? (l.soldAmount || l.currentBid) : l.currentBid), 0);
    const rem = Math.max(0, state.purseLakhs - spent);
    const bat = t.players.filter((l) => ['Batsmen', 'Marquee', 'Wicketkeepers'].includes(l.category)).length;
    const wk = t.players.filter((l) => l.category === 'Wicketkeepers').length;
    const bowl = t.players.filter((l) => ['Fast Bowlers', 'Spinners'].includes(l.category)).length;
    const ar = t.players.filter((l) => l.category === 'All-Rounders').length;
    const foreign = t.players.filter((l) => l.country && l.country !== 'India').length;
    const rowsHtml = t.players.length
      ? t.players.map((l) => `
        <li class="team-roster-item">
          <div class="player-cell-flex">
            <img src="${escapeHtml(l.image)}" alt="${escapeHtml(l.title)}" class="player-thumb">
            <div>
              <strong>${escapeHtml(l.title)}</strong>
              <span class="team-roster-sub">${escapeHtml(l.category)} • ${getCountryBadge(l.country || 'India')}</span>
            </div>
          </div>
          <div class="team-roster-right">
            <span class="cap-badge ${l.status === 'sold' ? 'is-capped' : 'is-uncapped'}">${l.status === 'sold' ? 'SOLD' : 'LEADING'}</span>
            <strong>${formatMoney(l.soldAmount || l.currentBid)}</strong>
          </div>
        </li>
      `).join('')
      : '<li class="feed-empty">No players acquired yet.</li>';

    return `
      <section class="team-roster-card" style="--roster-color: ${escapeHtml(t.color)}">
        <div class="team-roster-head">
          <div>
            <span class="team-color-dot" style="background: ${escapeHtml(t.color)}"></span>
            <strong>${escapeHtml(t.teamName)}</strong>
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
  }).join('');
}

document.getElementById('open-teams-modal-btn')?.addEventListener('click', () => {
  renderTeamsModal();
  document.getElementById('teams-squads-dialog')?.showModal();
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

document.getElementById('copy-room-code-btn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(state.roomCode); showToast(`Copied ${state.roomCode}`, 'success'); } catch {}
});

function connectWebSocket() {
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const ws = new WebSocket(`${proto}//${location.host}?room=${encodeURIComponent(state.roomCode)}`);
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (msg.serverNow) state.serverOffsetMs = msg.serverNow - Date.now();
    if (msg.type === 'init') {
      const r = msg.payload.room;
      state.roomCode = r.code;
      state.roomName = r.name;
      state.purseLakhs = r.purseLakhs || 10000;
      state.featuredLotId = r.featuredLotId || null;
      state.participants = r.participants || [];
      state.lots = r.lots || [];
      state.activeConnections = msg.payload.activeConnections;
      renderAll();
    } else if (msg.type === 'presence:update') {
      state.activeConnections = msg.payload.activeConnections;
      document.getElementById('device-count').textContent = `${state.activeConnections} online`;
    } else if (msg.type === 'room:participants') {
      state.participants = msg.payload.participants || [];
      renderAll();
    } else if (msg.type === 'stage:update') {
      state.featuredLotId = msg.payload.featuredLotId;
      if (msg.payload.lot) {
        const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
        if (idx >= 0) state.lots[idx] = msg.payload.lot;
      }
      renderLiveStage();
    } else if (msg.type === 'lot:updated') {
      const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
      const prevBid = idx >= 0 ? state.lots[idx].currentBid : null;
      if (idx >= 0) state.lots[idx] = msg.payload.lot;
      const cleanTeam = stripUser(msg.payload.latestBid.bidderName);
      showTopBidBanner(cleanTeam, msg.payload.latestBid.amount, msg.payload.lot.title);
      if (msg.payload.previousHighestBidderId === state.profile.bidderId && msg.payload.latestBid.bidderId !== state.profile.bidderId) {
        showToast(`Outbid on ${msg.payload.lot.title}! ${cleanTeam} bid ${formatMoney(msg.payload.latestBid.amount)}.`, 'outbid');
      } else if (msg.payload.latestBid.bidderId !== state.profile.bidderId) {
        showToast(`${cleanTeam} bid ${formatMoney(msg.payload.latestBid.amount)} on ${msg.payload.lot.title}.`, 'info');
      }
      if (msg.payload.purseWarning) {
        showToast(msg.payload.purseWarning.message, 'outbid');
      }
      renderAll();
      if (prevBid !== msg.payload.lot.currentBid) {
        document.querySelector('#team-live-stage .stage-big-price')?.classList.add('is-bid-updating');
      }
    } else if (msg.type === 'lot:sold') {
      const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
      if (idx >= 0) state.lots[idx] = msg.payload.lot;
      state.featuredLotId = msg.payload.featuredLotId || state.featuredLotId;
      state.participants = msg.payload.participants || state.participants;
      showToast(`${msg.payload.lot.title} SOLD to ${stripUser(msg.payload.lot.soldTo)} for ${formatMoney(msg.payload.lot.soldAmount)}!`, 'success');
      if (msg.payload.purseWarning) {
        showToast(msg.payload.purseWarning.message, 'outbid');
      }
      renderAll();
    } else if (msg.type === 'lot:undone') {
      const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
      if (idx >= 0) state.lots[idx] = msg.payload.lot;
      state.featuredLotId = msg.payload.featuredLotId || state.featuredLotId;
      showToast(`Auctioneer undid last action on ${msg.payload.lot.title}.`, 'info');
      renderAll();
      document.querySelector('#team-live-stage .stage-big-price')?.classList.add('is-bid-updating');
    } else if (msg.type === 'lot:created') {
      state.lots.unshift(msg.payload.lot);
      renderAll();
    }
  });
  ws.addEventListener('close', () => setTimeout(connectWebSocket, 500));
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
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
    state.activeConnections = data.activeConnections || 1;
    renderAll();
  } catch {
    // WebSocket init will still hydrate
  }
}

function setupDialogBehavior() {
  const needsClosedByFallback = !('closedBy' in HTMLDialogElement.prototype);
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.addEventListener('close', () => { dialog.returnValue = ''; });
    if (needsClosedByFallback && dialog.getAttribute('closedby') === 'any') {
      const isOutside = (e) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => { pressedOutside = isOutside(e); });
      dialog.addEventListener('pointerup', (e) => { if (pressedOutside && isOutside(e)) dialog.close(); });
    }
  }
}

setupDialogBehavior();
hydrateFromRest();
connectWebSocket();
