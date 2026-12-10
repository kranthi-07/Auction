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

function loadProfile() {
  try {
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
function getMinIncrement(b) { return b < 200 ? 10 : b < 500 ? 25 : b < 1000 ? 50 : 100; }
function getNextMinBid(lot) { return lot.bidCount === 0 ? lot.startingBid : lot.currentBid + getMinIncrement(lot.currentBid); }
function formatMoney(l) { return Number(l) >= 100 ? `₹${(Number(l) / 100).toFixed(2)} Cr` : `₹${Number(l)} L`; }
function formatCountdown(ms) {
  if (ms <= 0) return 'Sold / Closed';
  const s = Math.floor(ms / 1000);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}h ${p(m)}m ${p(sec)}s` : `${p(m)}m ${p(sec)}s`;
}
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
  const myTeam = state.profile.teamName.toLowerCase();
  if (lot.status === 'sold' && lot.soldTo) {
    return lot.soldTo.toLowerCase().includes(myTeam);
  }
  return lot.highestBidderId === state.profile.bidderId || (lot.highestBidderName || '').toLowerCase().includes(myTeam);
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
  document.getElementById('bidder-badge-text').textContent = state.profile.teamName;
  document.getElementById('your-team-title').textContent = state.profile.teamName;
  document.getElementById('device-count').textContent = `${state.activeConnections} online`;

  const myLots = state.lots.filter(isMyTeamLot);
  const spent = myLots.reduce((sum, l) => sum + (l.status === 'sold' ? (l.soldAmount || l.currentBid) : l.currentBid), 0);
  const remaining = Math.max(0, state.purseLakhs - spent);

  document.getElementById('your-remaining-purse').textContent = formatMoney(remaining);
  document.getElementById('your-spent-purse').textContent = formatMoney(spent);
  document.getElementById('your-squad-count').textContent = `${myLots.length} / 25`;

  const batsmen = myLots.filter((l) => ['Batsmen', 'Marquee', 'Wicketkeepers'].includes(l.category)).length;
  const bowlers = myLots.filter((l) => ['Fast Bowlers', 'Spinners'].includes(l.category)).length;
  const allRounders = myLots.filter((l) => l.category === 'All-Rounders').length;
  const foreignCount = myLots.filter((l) => l.country && l.country !== 'India').length;
  const subsCount = myLots.filter((l) => state.substitutions.has(l.id)).length;

  const reqs = [
    { label: 'Batsmen / WK', count: batsmen, target: 6, mode: 'min' },
    { label: 'Bowlers', count: bowlers, target: 6, mode: 'min' },
    { label: 'All-Rounders', count: allRounders, target: 4, mode: 'min' },
    { label: 'Foreign (✈️)', count: foreignCount, target: 8, mode: 'max' },
    { label: 'Substitutions', count: subsCount, target: 4, mode: 'max' }
  ];

  document.getElementById('requirements-grid').innerHTML = reqs.map((r) => {
    const ok = r.mode === 'min' ? r.count >= r.target : r.count <= r.target;
    const note = r.mode === 'min'
      ? (r.count >= r.target ? '✓ Requirement Met' : `Need ${r.target - r.count} more`)
      : `${r.target - r.count} slots left`;
    return `
      <div class="req-card ${ok && r.mode === 'min' ? 'is-met' : ''}">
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
              <p class="lot-subtitle">${escapeHtml(lot.stats || lot.subtitle)}</p>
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
  const lot = state.lots.find((l) => l.id === state.featuredLotId) || state.lots.find((l) => l.status !== 'sold') || state.lots[0];
  const stageEl = document.getElementById('team-live-stage');
  if (!lot) { stageEl.innerHTML = ''; return; }

  const now = getServerNow();
  const remaining = lot.endsAt - now;
  const isSold = lot.status === 'sold' || remaining <= 0;
  const isUrgent = !isSold && remaining <= 120_000;
  const isLeading = lot.highestBidderId === state.profile.bidderId;
  const inc = getMinIncrement(lot.currentBid);
  const nextMin = getNextMinBid(lot);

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
          <p class="stage-stats">${escapeHtml(lot.stats || lot.subtitle)}</p>
          <p class="stage-stats">Base Price: <strong>${formatMoney(lot.startingBid)}</strong></p>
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
              <span class="bid-amount-label">Gavel Timer</span>
              <div class="stage-timer ${isUrgent ? 'is-urgent' : ''}" data-timer-lot="${escapeHtml(lot.id)}">
                ${lot.status === 'sold' ? 'SOLD!' : formatCountdown(remaining)}
              </div>
            </div>
          </div>

          <div class="stage-quick-bids">
            <button type="button" class="primary-btn stage-bid-btn" data-bid="${nextMin}" ${isSold || isLeading ? 'disabled' : ''}>
              ${isSold ? (lot.status === 'sold' ? 'Sold' : 'Closed') : isLeading ? 'You Lead' : `Bid ${formatMoney(nextMin)}`}
            </button>
            <button type="button" class="quick-bid-btn" data-bid="${nextMin + inc}" ${isSold || isLeading ? 'disabled' : ''}>
              ${formatMoney(nextMin + inc)}
            </button>
            <button type="button" class="quick-bid-btn" data-bid="${nextMin + inc * 2}" ${isSold || isLeading ? 'disabled' : ''}>
              ${formatMoney(nextMin + inc * 2)}
            </button>
          </div>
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
  if (!res.ok) showToast(data.error || 'Bid rejected.', 'outbid');
  else showToast(`Bid of ${formatMoney(amount)} placed!`, 'success');
}

document.getElementById('team-live-stage').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-bid]');
  if (!btn) return;
  const lot = state.lots.find((l) => l.id === state.featuredLotId) || state.lots[0];
  if (lot) await placeBid(lot.id, Number(btn.dataset.bid));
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

document.getElementById('copy-room-code-btn').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(state.roomCode); showToast(`Copied ${state.roomCode}`, 'success'); } catch {}
});

setInterval(() => {
  const now = getServerNow();
  for (const el of document.querySelectorAll('[data-timer-lot]')) {
    const lot = state.lots.find((l) => l.id === el.dataset.timerLot);
    if (!lot || lot.status === 'sold') continue;
    const rem = lot.endsAt - now;
    el.textContent = formatCountdown(rem);
    el.classList.toggle('is-urgent', rem > 0 && rem <= 120_000);
  }
}, 1000);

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
      if (idx >= 0) state.lots[idx] = msg.payload.lot;
      showTopBidBanner(msg.payload.latestBid.bidderName, msg.payload.latestBid.amount, msg.payload.lot.title);
      if (msg.payload.previousHighestBidderId === state.profile.bidderId && msg.payload.latestBid.bidderId !== state.profile.bidderId) {
        showToast(`Outbid on ${msg.payload.lot.title}!`, 'outbid');
      }
      renderAll();
    } else if (msg.type === 'lot:sold') {
      const idx = state.lots.findIndex((l) => l.id === msg.payload.lot.id);
      if (idx >= 0) state.lots[idx] = msg.payload.lot;
      state.featuredLotId = msg.payload.featuredLotId || state.featuredLotId;
      state.participants = msg.payload.participants || state.participants;
      showToast(`${msg.payload.lot.title} SOLD to ${msg.payload.lot.soldTo} for ${formatMoney(msg.payload.lot.soldAmount)}!`, 'success');
      renderAll();
    } else if (msg.type === 'lot:created') {
      state.lots.unshift(msg.payload.lot);
      renderAll();
    }
  });
  ws.addEventListener('close', () => setTimeout(connectWebSocket, 2000));
}

connectWebSocket();
