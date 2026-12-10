const themeToggleBtn = document.getElementById('theme-toggle-btn');
const themeIconEl = document.getElementById('theme-icon');
const toastRegionEl = document.getElementById('toast-region');

const startAuctionDialog = document.getElementById('start-auction-dialog');
const startAuctionForm = document.getElementById('start-auction-form');
const startBidPreset = document.getElementById('start-bid-preset');
const startCustomBidWrap = document.getElementById('start-custom-bid-wrap');

const createRoomDialog = document.getElementById('create-room-dialog');
const createRoomForm = document.getElementById('create-room-form');

const roomCreatedDialog = document.getElementById('room-created-dialog');
const createdRoomCodeDisplay = document.getElementById('created-room-code-display');
const copyCreatedCodeBtn = document.getElementById('copy-created-code-btn');
const enterAuctionFloorLink = document.getElementById('enter-auction-floor-link');

const joinRoomDialog = document.getElementById('join-room-dialog');
const joinRoomForm = document.getElementById('join-room-form');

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
    });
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

function setupFormAriaSync() {
  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter((id) => id && id !== errorId);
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
  document.addEventListener('input', (e) => { if (e.target.hasAttribute('aria-invalid')) syncAria(e.target); });
  document.addEventListener('invalid', (e) => syncAria(e.target), true);
}

function showToast(message, variant = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast is-${variant}`;
  toast.textContent = message;
  toastRegionEl.append(toast);
  setTimeout(() => toast.remove(), 4500);
}

function getOrCreateProfile() {
  try {
    const tabSaved = JSON.parse(sessionStorage.getItem('apl_tab_profile') || 'null');
    if (tabSaved && tabSaved.bidderId) return tabSaved;
    const saved = JSON.parse(localStorage.getItem('apl_profile_v2') || 'null');
    if (saved && saved.bidderId) return saved;
  } catch {
    // ignore
  }
  const profile = {
    bidderId: `user-${crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36)}`,
    teamName: 'Mumbai Titans',
    username: 'Manager'
  };
  sessionStorage.setItem('apl_tab_profile', JSON.stringify(profile));
  localStorage.setItem('apl_profile_v2', JSON.stringify(profile));
  return profile;
}

function saveProfile(teamName, username, extra = {}) {
  const current = getOrCreateProfile();
  const cleanTeam = teamName.trim();
  const isDifferentTeam = current.teamName && current.teamName.toLowerCase() !== cleanTeam.toLowerCase();
  const profile = {
    bidderId: isDifferentTeam
      ? `user-${crypto.randomUUID ? crypto.randomUUID() : (Date.now().toString(36) + Math.random().toString(36).slice(2, 6))}`
      : current.bidderId,
    teamName: cleanTeam,
    username: username.trim(),
    ...extra
  };
  sessionStorage.setItem('apl_tab_profile', JSON.stringify(profile));
  localStorage.setItem('apl_profile_v2', JSON.stringify(profile));
  return profile;
}

// Start Auction (Auctioneer Only - No Team Name)
document.getElementById('start-auction-btn').addEventListener('click', () => {
  const p = getOrCreateProfile();
  document.getElementById('start-username').value = p.username || 'Auctioneer';
  startAuctionDialog.showModal();
});

startBidPreset.addEventListener('change', () => {
  startCustomBidWrap.hidden = startBidPreset.value !== 'custom';
});

document.getElementById('start-purse-pills')?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-purse]');
  if (!btn) return;
  document.getElementById('start-purse').value = btn.dataset.purse;
  for (const el of document.querySelectorAll('#start-purse-pills .seg-pill-btn')) {
    const active = el === btn;
    el.classList.toggle('is-active', active);
    el.setAttribute('aria-checked', String(active));
  }
});

startAuctionForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!startAuctionForm.checkValidity()) {
    startAuctionForm.reportValidity();
    return;
  }

  const username = document.getElementById('start-username').value.trim();
  const startingBidLakhs =
    startBidPreset.value === 'custom'
      ? Number(document.getElementById('start-custom-bid').value)
      : Number(startBidPreset.value);
  const purseLakhs = Number(document.getElementById('start-purse').value);

  const profile = saveProfile('Auctioneer', username);

  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomName: `APL Official Auction (${username})`,
      username,
      teamName: 'Auctioneer',
      participantId: profile.bidderId,
      purseLakhs,
      startingBidLakhs
    })
  });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Could not start auction.', 'outbid');
    return;
  }

  localStorage.setItem('apl_room_code', data.room.code);
  startAuctionDialog.close();
  createdRoomCodeDisplay.textContent = data.room.code;
  enterAuctionFloorLink.href = `/auction.html?room=${encodeURIComponent(data.room.code)}`;
  roomCreatedDialog.showModal();
});

// Start Your Own Auction
document.getElementById('create-own-auction-btn').addEventListener('click', () => {
  const p = getOrCreateProfile();
  document.getElementById('create-team-name').value = p.teamName === 'Auctioneer' || p.teamName === 'Mumbai Titans' ? '' : p.teamName;
  document.getElementById('create-username').value = p.username === 'Manager' ? '' : p.username;
  createRoomDialog.showModal();
});

createRoomForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!createRoomForm.checkValidity()) {
    createRoomForm.reportValidity();
    return;
  }

  const roomName = document.getElementById('create-room-name').value;
  const teamName = document.getElementById('create-team-name').value;
  const username = document.getElementById('create-username').value;
  const startingBidLakhs = Number(document.getElementById('create-bid-amount').value);
  const purseLakhs = Number(document.getElementById('create-purse').value);

  const profile = saveProfile(teamName, username);

  const res = await fetch('/api/rooms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      roomName,
      username,
      teamName,
      participantId: profile.bidderId,
      purseLakhs,
      startingBidLakhs,
      durationMinutes: 15
    })
  });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Could not create room.', 'outbid');
    return;
  }

  localStorage.setItem('apl_room_code', data.room.code);
  createRoomDialog.close();
  createdRoomCodeDisplay.textContent = data.room.code;
  enterAuctionFloorLink.href = `/auction.html?room=${encodeURIComponent(data.room.code)}`;
  roomCreatedDialog.showModal();
});

const DEFAULT_FRANCHISE_COLORS = [
  { id: 'blue', name: 'Royal Blue', hex: '#1d4ed8' },
  { id: 'gold', name: 'Amber Gold', hex: '#d97706' },
  { id: 'crimson', name: 'Crimson Red', hex: '#dc2626' },
  { id: 'emerald', name: 'Emerald Green', hex: '#059669' },
  { id: 'purple', name: 'Royal Purple', hex: '#7c3aed' },
  { id: 'orange', name: 'Sunriser Orange', hex: '#ea580c' },
  { id: 'teal', name: 'Ocean Teal', hex: '#0891b2' },
  { id: 'pink', name: 'Pink Royals', hex: '#db2777' }
];

const joinColorPicker = document.getElementById('join-color-picker');
const joinTeamColorInput = document.getElementById('join-team-color');
const joinColorStatus = document.getElementById('join-color-status');
const joinRoomCodeInput = document.getElementById('join-room-code');

function renderJoinColors(colors) {
  if (!joinColorPicker) return;
  if (!colors.length) {
    joinColorPicker.innerHTML = '<span class="hint">All preset colors are taken in this room.</span>';
    joinTeamColorInput.value = '#475569';
    return;
  }
  const currentSelected = colors.some((c) => c.hex === joinTeamColorInput.value)
    ? joinTeamColorInput.value
    : colors[0].hex;
  joinTeamColorInput.value = currentSelected;

  joinColorPicker.innerHTML = colors
    .map(
      (c) => `
      <button
        type="button"
        class="color-swatch-btn ${c.hex === currentSelected ? 'is-selected' : ''}"
        data-color-hex="${c.hex}"
        title="${c.name}"
        aria-label="${c.name}"
        aria-checked="${c.hex === currentSelected}"
        role="radio"
        style="--swatch: ${c.hex}"
      >
        <span class="swatch-dot"></span>
        <span class="swatch-name">${c.name}</span>
      </button>
    `
    )
    .join('');
}

async function refreshAvailableColorsForCode(code) {
  const clean = (code || '').trim().toUpperCase();
  if (clean.length < 4) {
    if (joinColorStatus) joinColorStatus.textContent = '(Enter room code to check taken colors)';
    renderJoinColors(DEFAULT_FRANCHISE_COLORS);
    return;
  }
  try {
    const res = await fetch(`/api/rooms/${encodeURIComponent(clean)}`);
    if (!res.ok) {
      if (joinColorStatus) joinColorStatus.textContent = '(Room not found yet)';
      renderJoinColors(DEFAULT_FRANCHISE_COLORS);
      return;
    }
    const data = await res.json();
    const avail = data.availableColors || DEFAULT_FRANCHISE_COLORS;
    if (joinColorStatus) joinColorStatus.textContent = `(${avail.length} colors available in ${clean})`;
    renderJoinColors(avail);
  } catch {
    renderJoinColors(DEFAULT_FRANCHISE_COLORS);
  }
}

joinColorPicker?.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-color-hex]');
  if (!btn) return;
  joinTeamColorInput.value = btn.dataset.colorHex;
  for (const el of joinColorPicker.querySelectorAll('.color-swatch-btn')) {
    const active = el === btn;
    el.classList.toggle('is-selected', active);
    el.setAttribute('aria-checked', String(active));
  }
});

let colorFetchTimer;
joinRoomCodeInput?.addEventListener('input', () => {
  clearTimeout(colorFetchTimer);
  colorFetchTimer = setTimeout(() => refreshAvailableColorsForCode(joinRoomCodeInput.value), 220);
});

// Join Room
const openJoinHandler = () => {
  const p = getOrCreateProfile();
  document.getElementById('join-team-name').value = p.teamName === 'Auctioneer' || p.teamName === 'Mumbai Titans' ? '' : p.teamName;
  document.getElementById('join-username').value = p.username === 'Manager' ? '' : p.username;
  const savedCode = localStorage.getItem('apl_room_code') || '';
  if (savedCode && !joinRoomCodeInput.value) joinRoomCodeInput.value = savedCode;
  refreshAvailableColorsForCode(joinRoomCodeInput.value);
  joinRoomDialog.showModal();
};
document.getElementById('open-join-btn').addEventListener('click', openJoinHandler);
document.getElementById('hero-join-btn').addEventListener('click', openJoinHandler);

joinRoomForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!joinRoomForm.checkValidity()) {
    joinRoomForm.reportValidity();
    return;
  }

  const code = document.getElementById('join-room-code').value.trim().toUpperCase();
  const teamName = document.getElementById('join-team-name').value;
  const username = document.getElementById('join-username').value;
  const teamColor = joinTeamColorInput.value || '#1d4ed8';
  const profile = saveProfile(teamName, username, { teamColor });

  const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      participantId: profile.bidderId,
      teamName,
      username,
      teamColor
    })
  });
  const data = await res.json();
  if (!res.ok) {
    showToast(data.error || 'Could not join room.', 'outbid');
    refreshAvailableColorsForCode(code);
    return;
  }

  localStorage.setItem('apl_room_code', data.room.code);
  location.href = `/team-room.html?room=${encodeURIComponent(data.room.code)}`;
});

copyCreatedCodeBtn.addEventListener('click', async () => {
  const code = createdRoomCodeDisplay.textContent;
  try {
    await navigator.clipboard.writeText(code);
    copyCreatedCodeBtn.textContent = 'Copied!';
    setTimeout(() => { copyCreatedCodeBtn.textContent = 'Copy Code'; }, 1500);
  } catch {
    showToast(`Room Code: ${code}`);
  }
});

setupDialogBehavior();
setupFormAriaSync();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}
