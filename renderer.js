// DOM Elements
const apps = {
  audioPlayer: {
    btnStart: document.getElementById('btn-start-audioPlayer'),
    btnStop: document.getElementById('btn-stop-audioPlayer'),
    btnClear: document.getElementById('btn-clear-audioPlayer'),
    badge: document.getElementById('status-badge-audioPlayer'),
    console: document.getElementById('console-audioPlayer'),
    pidTag: document.getElementById('pid-tag-audioPlayer'),
  },
  customNotif: {
    btnStart: document.getElementById('btn-start-customNotif'),
    btnStop: document.getElementById('btn-stop-customNotif'),
    btnClear: document.getElementById('btn-clear-customNotif'),
    btnMute: document.getElementById('btn-mute-customNotif'),
    badge: document.getElementById('status-badge-customNotif'),
    console: document.getElementById('console-customNotif'),
    pidTag: document.getElementById('pid-tag-customNotif'),
  },
  systemBooster: {
    btnStart: document.getElementById('btn-start-systemBooster'),
    btnStop: document.getElementById('btn-stop-systemBooster'),
    btnClear: document.getElementById('btn-clear-systemBooster'),
    badge: document.getElementById('status-badge-systemBooster'),
    console: document.getElementById('console-systemBooster'),
    pidTag: document.getElementById('pid-tag-systemBooster'),
  }
};

// Update system clock
function updateClock() {
  const clockEl = document.getElementById('system-time');
  if (clockEl) {
    const now = new Date();
    clockEl.textContent = now.toLocaleTimeString();
  }
}
setInterval(updateClock, 1000);
updateClock();

// Helper to append log lines to consoles
function appendLog(appKey, data, type = 'stdout') {
  const app = apps[appKey];
  if (!app) return;

  const line = document.createElement('div');
  line.className = `console-line ${type}-msg`;
  line.textContent = data.trimEnd();

  // Handle carriage return and newline formatting if needed
  app.console.appendChild(line);

  // Auto scroll to bottom
  app.console.scrollTop = app.console.scrollHeight;
}

// Update app UI components state
function updateUIState(appKey, status, pid = null) {
  const app = apps[appKey];
  if (!app) return;

  // Update Badge
  app.badge.className = `status-badge ${status}`;
  const dot = app.badge.querySelector('.status-dot');
  const text = app.badge.querySelector('.status-text');
  
  if (status === 'running') {
    text.textContent = 'Running';
    app.pidTag.textContent = `PID: ${pid}`;
    app.btnStart.disabled = true;
    app.btnStop.disabled = false;
  } else if (status === 'starting') {
    text.textContent = 'Starting';
    app.pidTag.textContent = 'PID: ...';
    app.btnStart.disabled = true;
    app.btnStop.disabled = true;
  } else {
    text.textContent = 'Stopped';
    app.pidTag.textContent = 'PID: --';
    app.btnStart.disabled = false;
    app.btnStop.disabled = true;
  }
}

// Update Mute Button UI State
function updateMuteUI(appKey, isMuted) {
  const app = apps[appKey];
  if (!app || !app.btnMute) return;

  const icon = app.btnMute.querySelector('svg');
  if (isMuted) {
    app.btnMute.classList.add('muted');
    app.btnMute.title = 'Unmute notifications';
    icon.innerHTML = '<path d="M11 5L6 9H2v6h4l5 4V5z" /><line x1="23" y1="9" x2="17" y2="15" /><line x1="17" y1="9" x2="23" y2="15" />';
  } else {
    app.btnMute.classList.remove('muted');
    app.btnMute.title = 'Mute notifications';
    icon.innerHTML = '<path d="M11 5L6 9H2v6h4l5 4V5z" /><path class="volume-waves" d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />';
  }
}

// Initialize Application UI
async function init() {
  try {
    const statuses = await window.electronAPI.getAppsStatus();
    for (const key in statuses) {
      const appInfo = statuses[key];
      updateUIState(key, appInfo.status, appInfo.pid);
    }
    
    // Load initial mute state
    const muteStatus = await window.electronAPI.getMuteStatus('customNotif');
    updateMuteUI('customNotif', muteStatus.mute);

    // Load initial volume boost state
    const boostData = await window.electronAPI.getVolumeBoost();
    updateBoosterUI(boostData.boostPercent || 100);
  } catch (error) {
    console.error('Failed to retrieve application status:', error);
  }
}

// Volume Booster Controls
const boosterSlider = document.getElementById('booster-slider');
const boosterValText = document.getElementById('booster-val-text');
const boosterStatusText = document.getElementById('booster-status-text');
const presetBtns = document.querySelectorAll('.preset-btn');

function updateBoosterUI(boostVal) {
  const boostPercent = parseInt(boostVal) || 100;
  if (boosterSlider) boosterSlider.value = boostPercent;
  if (boosterValText) boosterValText.textContent = `${boostPercent}%`;
  if (boosterStatusText) {
    if (boostPercent > 100) {
      boosterStatusText.textContent = `${boostPercent}% Boosted ⚡`;
    } else {
      boosterStatusText.textContent = `100% Normal`;
    }
  }

  presetBtns.forEach(btn => {
    const b = parseInt(btn.getAttribute('data-boost'));
    if (b === boostPercent) {
      btn.classList.add('active');
    } else {
      btn.classList.remove('active');
    }
  });
}

if (boosterSlider) {
  boosterSlider.addEventListener('input', (e) => {
    const val = e.target.value;
    updateBoosterUI(val);
    window.electronAPI.setVolumeBoost(val);
  });
}

presetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const val = btn.getAttribute('data-boost');
    updateBoosterUI(val);
    window.electronAPI.setVolumeBoost(val);
  });
});

// Event Listeners for Start Buttons
for (const key in apps) {
  const app = apps[key];

  app.btnStart.addEventListener('click', async () => {
    appendLog(key, `[System] Launching application...\n`, 'system');
    const result = await window.electronAPI.startApp(key);
    if (!result.success) {
      appendLog(key, `[System Error] Failed to start: ${result.error}\n`, 'stderr');
    }
  });

  app.btnStop.addEventListener('click', async () => {
    appendLog(key, `[System] Stopping application...\n`, 'system');
    const result = await window.electronAPI.stopApp(key);
    if (!result.success) {
      appendLog(key, `[System Error] Failed to stop: ${result.error}\n`, 'stderr');
    }
  });

  app.btnClear.addEventListener('click', () => {
    app.console.innerHTML = '';
    const line = document.createElement('div');
    line.className = 'console-line system-msg';
    line.textContent = 'Console cleared.';
    app.console.appendChild(line);
  });

  // Bind Mute button if exists
  if (app.btnMute) {
    app.btnMute.addEventListener('click', async () => {
      const isMuted = !app.btnMute.classList.contains('muted');
      const result = await window.electronAPI.setMuteStatus(key, isMuted);
      if (result.success) {
        updateMuteUI(key, isMuted);
        appendLog(key, `[System] Notifications ${isMuted ? 'muted' : 'unmuted'}.\n`, 'system');
      } else {
        appendLog(key, `[System Error] Failed to change mute status: ${result.error}\n`, 'stderr');
      }
    });
  }
}

// IPC Subscriptions from Main Process
window.electronAPI.onAppLog(({ appKey, data, type }) => {
  appendLog(appKey, data, type === 'stderr' ? 'stderr' : 'stdout');
});

window.electronAPI.onAppStatusChange(({ appKey, status, pid, log }) => {
  updateUIState(appKey, status, pid);
  if (log) {
    appendLog(appKey, `[System] ${log}`, 'system');
  }
});

// Window Controls
document.getElementById('win-min').addEventListener('click', () => {
  window.electronAPI.minimizeWindow();
});
document.getElementById('win-max').addEventListener('click', () => {
  window.electronAPI.maximizeWindow();
});
document.getElementById('win-close').addEventListener('click', () => {
  window.electronAPI.closeWindow();
});

// Run Init
init();

