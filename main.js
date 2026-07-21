const { app, BrowserWindow, ipcMain, Tray, Menu, nativeImage } = require('electron');
const path = require('path');
const { spawn, exec } = require('child_process');
const fs = require('fs');

// Disable GPU shader disk cache to avoid Windows permission errors
app.commandLine.appendSwitch('disable-gpu-shader-disk-cache');

let mainWindow = null;
let tray = null;
let isQuitting = false;

// Track active child processes
const childProcesses = {
  audioPlayer: {
    name: 'Audio Player',
    cwd: 'D:\\audioplayer',
    command: 'node_modules\\electron\\dist\\electron.exe',
    args: ['.'],
    process: null,
    pid: null,
    status: 'stopped', // 'stopped', 'starting', 'running'
  },
  customNotif: {
    name: 'Custom Notification',
    cwd: 'D:\\custom-notification',
    command: 'python',
    args: ['custom_notif.py'],
    process: null,
    pid: null,
    status: 'stopped', // 'stopped', 'starting', 'running'
  },
  systemBooster: {
    name: 'System Volume Booster',
    cwd: 'D:\\system-booster',
    command: 'python',
    args: ['booster.py'],
    process: null,
    pid: null,
    status: 'stopped', // 'stopped', 'starting', 'running'
  }
};

// 16x16 Base64 PNG representing a cyan ring/crosshair tray icon
const trayIconBase64 = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAW0lEQVQ4T2NkoBAwUqifAb/h/6dDGBgYQpGEmfAaQDSIwYkBpBqEAMwGhA0IG/CPAUzOxAYQDQi3AaFm0MIATHPCDcA2IFxAYAPCDcA2INwAwtYg3ADC1qAbgGwAAI2NEBE44nB2AAAAAElFTkSuQmCC';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 900,
    height: 700,
    frame: false, // frameless window
    icon: path.join(__dirname, 'app-logo-v2.ico'), // Set taskbar icon
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
    title: 'App Center Launcher',
  });

  mainWindow.loadFile('index.html');

  // Prevent app exit when closing window, hide to tray instead
  mainWindow.on('close', (event) => {
    if (!isQuitting) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

// Helper to kill a Windows process tree (shell + actual child process)
function killProcessTree(pid) {
  return new Promise((resolve) => {
    if (!pid) return resolve();
    console.log(`Killing process tree for PID: ${pid}`);
    exec(`taskkill /pid ${pid} /T /F`, (error, stdout, stderr) => {
      if (error) {
        console.error(`Error killing process ${pid}:`, error.message);
      }
      resolve();
    });
  });
}

// Clean up all running processes before exit
async function cleanUpAllProcesses() {
  const killPromises = [];
  for (const key in childProcesses) {
    const appInfo = childProcesses[key];
    if (appInfo.process && appInfo.pid) {
      killPromises.push(killProcessTree(appInfo.pid));
      appInfo.process = null;
      appInfo.pid = null;
      appInfo.status = 'stopped';
    }
  }
  await Promise.all(killPromises);
}

// System Tray Management
function createTray() {
  try {
    const iconPath = path.join(__dirname, 'app-logo-v2.png');
    let icon = nativeImage.createFromPath(iconPath);
    
    if (icon.isEmpty()) {
      console.error('Failed to load tray icon from path:', iconPath);
      icon = nativeImage.createEmpty();
    } else {
      // Resize to 24x24 for a larger, sharper appearance in system tray
      icon = icon.resize({ width: 24, height: 24 });
    }
    
    tray = new Tray(icon);
    tray.setToolTip('App Center Launcher');

    // Toggle window on left-click
    tray.on('click', () => {
      if (mainWindow) {
        if (mainWindow.isVisible()) {
          mainWindow.hide();
        } else {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    });

    updateTrayMenu();
  } catch (error) {
    console.error('Error creating system tray icon:', error);
  }
}


function updateTrayMenu() {
  if (!tray) return;

  const audioActionLabel = childProcesses.audioPlayer.status === 'running' ? 'Stop' : 'Start';
  const notifActionLabel = childProcesses.customNotif.status === 'running' ? 'Stop' : 'Start';

  const contextMenu = Menu.buildFromTemplate([
    { label: 'App Center Launcher', enabled: false },
    { type: 'separator' },
    {
      label: 'Show Dashboard',
      click: () => {
        if (mainWindow) {
          mainWindow.show();
          mainWindow.focus();
        }
      }
    },
    {
      label: 'Hide Dashboard',
      click: () => {
        if (mainWindow) mainWindow.hide();
      }
    },
    { type: 'separator' },
    {
      label: `${audioActionLabel} Audio Player`,
      click: () => handleTrayAppControl('audioPlayer')
    },
    {
      label: `${notifActionLabel} Custom Notification`,
      click: () => handleTrayAppControl('customNotif')
    },
    { type: 'separator' },
    {
      label: 'Quit',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);

  tray.setContextMenu(contextMenu);
}

async function handleTrayAppControl(appKey) {
  const appInfo = childProcesses[appKey];
  if (!appInfo) return;

  if (appInfo.status === 'running') {
    await stopApplication(appKey);
  } else if (appInfo.status === 'stopped') {
    await startApplication(appKey);
  }
}

// Spawning and Control Helpers
async function startApplication(appKey) {
  const appInfo = childProcesses[appKey];
  if (!appInfo) return { success: false, error: 'Unknown application' };
  if (appInfo.status === 'running' || appInfo.status === 'starting') {
    return { success: false, error: 'Application is already active' };
  }

  // Verify target directory exists
  if (!fs.existsSync(appInfo.cwd)) {
    const errMsg = `Directory not found: "${appInfo.cwd}". Please make sure this folder exists.`;
    if (mainWindow) {
      mainWindow.webContents.send('app-log', { appKey, data: errMsg + '\n', type: 'stderr' });
    }
    return { success: false, error: errMsg };
  }

  appInfo.status = 'starting';
  updateTrayMenu();
  if (mainWindow) {
    mainWindow.webContents.send('app-status-change', { appKey, status: 'starting' });
  }

  try {
    const child = spawn(appInfo.command, appInfo.args, {
      cwd: appInfo.cwd,
      shell: true,
      detached: false
    });

    appInfo.process = child;
    appInfo.pid = child.pid;
    appInfo.status = 'running';
    updateTrayMenu();

    if (mainWindow) {
      mainWindow.webContents.send('app-status-change', { 
        appKey, 
        status: 'running', 
        pid: child.pid,
        log: `Process started successfully with PID: ${child.pid}\n` 
      });
    }

    // Capture stdout
    child.stdout.on('data', (data) => {
      if (mainWindow) {
        mainWindow.webContents.send('app-log', { appKey, data: data.toString(), type: 'stdout' });
      }
    });

    // Capture stderr
    child.stderr.on('data', (data) => {
      if (mainWindow) {
        mainWindow.webContents.send('app-log', { appKey, data: data.toString(), type: 'stderr' });
      }
    });

    // Handle spawn error
    child.on('error', (err) => {
      console.error(`Spawn error on ${appKey}:`, err);
      appInfo.status = 'stopped';
      appInfo.pid = null;
      appInfo.process = null;
      updateTrayMenu();
      if (mainWindow) {
        mainWindow.webContents.send('app-status-change', { appKey, status: 'stopped', pid: null });
        mainWindow.webContents.send('app-log', { appKey, data: `Execution Error: ${err.message}\n`, type: 'stderr' });
      }
    });

    // Handle exit
    child.on('close', (code, signal) => {
      console.log(`Child process ${appKey} exited with code ${code} and signal ${signal}`);
      appInfo.status = 'stopped';
      appInfo.pid = null;
      appInfo.process = null;
      updateTrayMenu();
      if (mainWindow) {
        mainWindow.webContents.send('app-status-change', { 
          appKey, 
          status: 'stopped', 
          pid: null,
          log: `Process exited with code ${code} (signal: ${signal || 'none'})\n` 
        });
      }
    });

    return { success: true, pid: child.pid };
  } catch (error) {
    appInfo.status = 'stopped';
    appInfo.pid = null;
    appInfo.process = null;
    updateTrayMenu();
    if (mainWindow) {
      mainWindow.webContents.send('app-status-change', { appKey, status: 'stopped', pid: null });
    }
    return { success: false, error: error.message };
  }
}

async function stopApplication(appKey) {
  const appInfo = childProcesses[appKey];
  if (!appInfo || !appInfo.pid) {
    return { success: false, error: 'Application is not running' };
  }

  const targetPid = appInfo.pid;
  if (mainWindow) {
    mainWindow.webContents.send('app-log', { appKey, data: `Stopping process tree for PID ${targetPid}...\n`, type: 'stdout' });
  }

  await killProcessTree(targetPid);

  appInfo.status = 'stopped';
  appInfo.pid = null;
  appInfo.process = null;
  updateTrayMenu();

  if (mainWindow) {
    mainWindow.webContents.send('app-status-change', { appKey, status: 'stopped', pid: null });
  }

  return { success: true };
}

// IPC Handlers
ipcMain.on('window-minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.on('window-maximize', () => {
  if (mainWindow) {
    if (mainWindow.isMaximized()) {
      mainWindow.unmaximize();
    } else {
      mainWindow.maximize();
    }
  }
});

ipcMain.on('window-close', () => {
  if (mainWindow) mainWindow.close(); // Hides window via close listener
});

ipcMain.handle('get-apps-status', () => {
  const statusList = {};
  for (const key in childProcesses) {
    statusList[key] = {
      name: childProcesses[key].name,
      status: childProcesses[key].status,
      pid: childProcesses[key].pid,
      cwd: childProcesses[key].cwd
    };
  }
  return statusList;
});

ipcMain.handle('start-app', async (event, appKey) => {
  return await startApplication(appKey);
});

ipcMain.handle('stop-app', async (event, appKey) => {
  return await stopApplication(appKey);
});

ipcMain.handle('set-mute-status', async (event, appKey, isMuted) => {
  if (appKey === 'customNotif') {
    try {
      const configPath = 'D:\\custom-notification\\config.json';
      const config = { mute: isMuted };
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
      return { success: true };
    } catch (e) {
      console.error('Failed to write mute status:', e);
      return { success: false, error: e.message };
    }
  }
  return { success: false, error: 'App does not support mute' };
});

ipcMain.handle('get-mute-status', async (event, appKey) => {
  if (appKey === 'customNotif') {
    try {
      const configPath = 'D:\\custom-notification\\config.json';
      if (fs.existsSync(configPath)) {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        return { success: true, mute: !!config.mute };
      }
    } catch (e) {
      console.error('Failed to read mute status:', e);
    }
  }
  return { success: true, mute: false };
});

ipcMain.handle('set-volume-boost', async (event, boostVal) => {
  try {
    const boostPath = 'D:\\audioplayer\\volume_boost.json';
    const boostPercent = Math.min(500, Math.max(100, parseInt(boostVal) || 100));
    fs.writeFileSync(boostPath, JSON.stringify({ boostPercent }, null, 2));
    return { success: true, boostPercent };
  } catch (e) {
    console.error('Failed to set volume boost:', e);
    return { success: false, error: e.message };
  }
});

ipcMain.handle('get-volume-boost', async () => {
  try {
    const boostPath = 'D:\\audioplayer\\volume_boost.json';
    if (fs.existsSync(boostPath)) {
      const data = JSON.parse(fs.readFileSync(boostPath, 'utf8'));
      return { success: true, boostPercent: data.boostPercent || 100 };
    }
  } catch (e) {
    console.error('Failed to read volume boost:', e);
  }
  return { success: true, boostPercent: 100 };
});


// App Lifecycle
app.whenReady().then(() => {
  createWindow();
  createTray();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', async () => {
  // If we close windows on macOS, the app usually stays active in menu bar / dock.
  // On Windows, if tray is active, we don't quit either unless isQuitting is true.
  if (process.platform !== 'darwin' && isQuitting) {
    app.quit();
  }
});

app.on('before-quit', async (event) => {
  console.log('App is quitting. Performing final cleanup...');
  const activeProcesses = Object.values(childProcesses).some(appInfo => appInfo.pid);
  if (activeProcesses) {
    event.preventDefault();
    await cleanUpAllProcesses();
    app.quit();
  }
});
