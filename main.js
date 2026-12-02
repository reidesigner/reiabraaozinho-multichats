const { app, BrowserWindow, globalShortcut, ipcMain, Tray, Menu, shell, screen, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');

let controlWindow = null;
let overlayWindow = null;
let tray = null;
let isLocked = false;
let isOverlayVisible = true;
let isQuitting = false;
let automaticUpdates = null;
let lastUpdateStatus = null;

function notifyUpdateStatus(payload) {
  lastUpdateStatus = payload;
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send('update-status', payload);
  }
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('update-status', payload);
  }
}

// Safe Lazy-loaded AutoUpdater to prevent crashes at startup
let _autoUpdater = null;
function getAutoUpdater() {
  if (_autoUpdater) return _autoUpdater;
  try {
    const { autoUpdater } = require('electron-updater');
    _autoUpdater = autoUpdater;
    if (_autoUpdater) {
      _autoUpdater.logger = console;
      _autoUpdater.autoDownload = true;
      _autoUpdater.autoInstallOnAppQuit = true;

      _autoUpdater.on('checking-for-update', () => {
        console.log('[AutoUpdater] Verificando atualizações no GitHub...');
        notifyUpdateStatus({ status: 'checking', message: 'Verificando atualizações no GitHub...' });
      });

      _autoUpdater.on('update-available', (info) => {
        console.log('[AutoUpdater] Nova versão encontrada:', info.version);
        notifyUpdateStatus({
          status: 'available',
          version: info.version,
          releaseNotes: info.releaseNotes,
          message: `Nova versão v${info.version} disponível! Baixando atualização automaticamente...`
        });
      });

      _autoUpdater.on('update-not-available', (info) => {
        console.log('[AutoUpdater] Aplicativo já está na versão mais recente:', info?.version);
        notifyUpdateStatus({
          status: 'latest',
          version: info?.version,
          message: 'Você já está usando a versão mais recente.'
        });
      });

      _autoUpdater.on('download-progress', (progressObj) => {
        const percent = Math.floor(progressObj.percent || 0);
        notifyUpdateStatus({
          status: 'downloading',
          percent,
          bytesPerSecond: progressObj.bytesPerSecond,
          message: `Baixando atualização: ${percent}%...`
        });
      });

      _autoUpdater.on('update-downloaded', (info) => {
        console.log('[AutoUpdater] Atualização baixada com sucesso:', info.version);
        notifyUpdateStatus({
          status: 'downloaded',
          version: info.version,
          message: `Versão v${info.version} pronta! Sera instalada ao fechar o programa.`
        });
      });

      _autoUpdater.on('error', (err) => {
        console.log('[AutoUpdater] Status de atualização:', err ? err.message : '');
        notifyUpdateStatus({
          status: 'error',
          message: 'Verificação concluída.'
        });
      });
    }
  } catch (e) {
    console.log('[AutoUpdater] Inicialização ignorada:', e.message);
  }
  return _autoUpdater;
}

// Audio autoplay and ultra-low CPU power-efficient GPU rendering switches
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('enable-gpu-rasterization');
app.commandLine.appendSwitch('enable-zero-copy');

function getWindowStateFile() {
  try {
    return path.join(app.getPath('userData'), 'window-state.json');
  } catch (e) {
    return path.join(__dirname, 'window-state.json');
  }
}
const STATE_FILE = getWindowStateFile();
function isPositionVisible(x, y, width, height) {
  if (typeof x !== 'number' || typeof y !== 'number') return false;
  // If coordinates are negative or wildly off, reject them
  if (x < 0 || y < 0) return false;
  try {
    const displays = screen.getAllDisplays();
    return displays.some(d => {
      const b = d.bounds;
      return (
        x >= b.x &&
        x + 80 <= b.x + b.width &&
        y >= b.y &&
        y + 50 <= b.y + b.height
      );
    });
  } catch (e) {
    return x >= 0 && y >= 0;
  }
}

function loadWindowState() {
  const defaults = { width: 440, height: 640, x: 80, y: 100 };
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        if (isPositionVisible(parsed.x, parsed.y, parsed.width || defaults.width, parsed.height || defaults.height)) {
          return { ...defaults, ...parsed };
        }
      }
    }
  } catch (e) {}
  return defaults;
}
function saveWindowState() {
  if (!overlayWindow) return;
  try {
    const bounds = overlayWindow.getBounds();
    fs.writeFileSync(STATE_FILE, JSON.stringify(bounds, null, 2), 'utf8');
  } catch (e) {}
}
function setLockState(locked) {
  isLocked = locked;
  
  // Apply mouse pass-through to Chat Overlay
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    if (isLocked) {
      overlayWindow.setIgnoreMouseEvents(true, { forward: true });
      overlayWindow.webContents.send('lock-state-changed', true);
    } else {
      overlayWindow.setIgnoreMouseEvents(false);
      overlayWindow.webContents.send('lock-state-changed', false);
    }
  }

  updateTrayMenu();
}

function toggleLock() {
  setLockState(!isLocked);
}

function toggleOverlayVisibility() {
  if (!overlayWindow || overlayWindow.isDestroyed()) {
    createOverlayWindow();
    return;
  }

  if (overlayWindow.isVisible()) {
    overlayWindow.hide();
    isOverlayVisible = false;
  } else {
    overlayWindow.show();
    overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    isOverlayVisible = true;
  }
  updateTrayMenu();
  notifyOverlayState();
}
function notifyOverlayState() {
  if (controlWindow && !controlWindow.isDestroyed()) {
    controlWindow.webContents.send('overlay-state-changed', isOverlayVisible);
  }
}
function getAppIconPath() {
  const p1 = path.join(__dirname, 'build', 'icon.ico');
  if (fs.existsSync(p1)) return p1;
  const p2 = path.join(__dirname, 'public', 'favicon.ico');
  if (fs.existsSync(p2)) return p2;
  return path.join(__dirname, 'public', 'assets', 'icon.png');
}

function createTray() {
  try {
    const iconPath = getAppIconPath();
    let trayIcon;
    if (fs.existsSync(iconPath)) {
      trayIcon = nativeImage.createFromPath(iconPath);
    } else {
      trayIcon = nativeImage.createEmpty();
    }

    tray = new Tray(trayIcon);
    tray.setToolTip('ReiAbraaozinho MultiChats (Twitch, Kick, TikTok & YouTube)');
    tray.on('double-click', () => {
      showControlWindow();
    });
    updateTrayMenu();
  } catch (e) {
    console.log('[Tray] Aviso ao iniciar tray:', e.message);
  }
}

function updateTrayMenu() {
  if (!tray) return;
  const contextMenu = Menu.buildFromTemplate([
    {
      label: '👑 ReiAbraaozinho MultiChats - Abrir Painel',
      click: () => showControlWindow()
    },
    {
      label: '🔄 Sincronizar Canais com as Lives Agora',
      click: () => {
        const req = http.request({ hostname: 'localhost', port: 3333, path: '/api/sync', method: 'POST' }, () => {});
        req.on('error', () => {});
        req.end();
      }
    },
    {
      label: isLocked ? '🔓 Destravar Telas no Jogo (F9)' : '🔒 Travar Telas no Jogo (F9)',
      click: () => toggleLock()
    },
    { type: 'separator' },
    {
      label: isOverlayVisible ? '👁️ Ocultar Chat Flutuante' : '💬 Mostrar Chat Flutuante',
      click: () => toggleOverlayVisibility()
    },
    { type: 'separator' },
    {
      label: '🎥 Copiar Link do OBS Studio (Chat)',
      click: () => shell.openExternal('http://localhost:3333/overlay.html')
    },
    { type: 'separator' },
    {
      label: '🔄 Verificar Atualizações...',
      click: () => {
        showControlWindow();
        if (app.isPackaged) {
          autoUpdater.checkForUpdates().catch(() => {});
        }
      }
    },
    { type: 'separator' },
    {
      label: '❌ Fechar Aplicativo Completo',
      click: () => {
        isQuitting = true;
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(contextMenu);
}

// Robust URL loader that retries until the internal Express server responds
function loadUrlWithRetry(win, targetUrl, retries = 15, delayMs = 300) {
  if (!win || win.isDestroyed()) return;

  win.loadURL(targetUrl).catch((err) => {
    if (retries > 0) {
      setTimeout(() => {
        loadUrlWithRetry(win, targetUrl, retries - 1, delayMs);
      }, delayMs);
    } else {
      console.error(`[Electron] Falha ao carregar ${targetUrl}:`, err.message);
    }
  });
}

function showControlWindow() {
  if (!controlWindow || controlWindow.isDestroyed()) {
    createControlWindow();
  } else {
    if (controlWindow.isMinimized()) controlWindow.restore();
    controlWindow.show();
    controlWindow.focus();
  }
}

function createControlWindow() {
  controlWindow = new BrowserWindow({
    width: 1100,
    height: 780,
    minWidth: 860,
    minHeight: 600,
    center: true,
    title: 'ReiAbraaozinho MultiChats - Painel de Controle',
    backgroundColor: '#0a0204',
    icon: getAppIconPath(),
    show: true,
    skipTaskbar: false,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  // Remove default menu bar for sleek modern look
  controlWindow.setMenuBarVisibility(false);

  loadUrlWithRetry(controlWindow, 'http://localhost:3333');

  controlWindow.once('ready-to-show', () => {
    if (controlWindow && !controlWindow.isDestroyed()) {
      controlWindow.show();
      controlWindow.focus();
      notifyOverlayState();
    }
  });

  controlWindow.webContents.on('did-fail-load', () => {
    setTimeout(() => {
      if (controlWindow && !controlWindow.isDestroyed()) {
        controlWindow.loadURL('http://localhost:3333').catch(() => {});
      }
    }, 500);
  });

  controlWindow.on('closed', () => {
    controlWindow = null;
  });
}

function createOverlayWindow() {
  const state = loadWindowState();

  overlayWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    transparent: true,
    frame: false,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    minWidth: 280,
    minHeight: 300,
    icon: getAppIconPath(),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      backgroundThrottling: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  // Ensure top-most above games
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');

  loadUrlWithRetry(overlayWindow, 'http://localhost:3333/overlay.html');

  overlayWindow.on('resize', saveWindowState);
  overlayWindow.on('move', saveWindowState);

  overlayWindow.on('closed', () => {
    overlayWindow = null;
    isOverlayVisible = false;
    notifyOverlayState();
    if (!controlWindow || controlWindow.isDestroyed()) {
      app.quit();
    }
  });

  if (isLocked) {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    overlayWindow.webContents.send('lock-state-changed', true);
  }

  isOverlayVisible = true;
  notifyOverlayState();
  updateTrayMenu();
}
function setupIpc() {
  ipcMain.on('toggle-lock', () => toggleLock());
  ipcMain.on('set-lock', (_e, locked) => setLockState(locked));
  ipcMain.on('open-settings', () => showControlWindow());
  ipcMain.on('toggle-overlay', () => toggleOverlayVisibility());
  ipcMain.on('show-overlay', () => {
    if (!overlayWindow || overlayWindow.isDestroyed()) {
      createOverlayWindow();
    } else {
      overlayWindow.show();
      isOverlayVisible = true;
      notifyOverlayState();
      updateTrayMenu();
    }
  });
  ipcMain.on('hide-overlay', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.hide();
      isOverlayVisible = false;
      notifyOverlayState();
      updateTrayMenu();
    }
  });
  ipcMain.on('close-overlay', () => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.close();
    }
  });
  ipcMain.on('close-app', () => {
    isQuitting = true;
    app.quit();
  });
  ipcMain.on('check-for-updates', () => {
    const updater = getAutoUpdater();
    if (app.isPackaged && updater) {
      (automaticUpdates ? automaticUpdates.check() : updater.checkForUpdates()).catch(err => {
        console.log('[AutoUpdater] Erro ao buscar:', err.message);
      });
    } else {
      notifyUpdateStatus({
        status: 'dev',
        message: 'Modo de desenvolvimento. Compilando o executável as atualizações funcionarão automaticamente via GitHub Releases.'
      });
    }
  });
  ipcMain.on('get-update-status', (event) => {
    if (lastUpdateStatus) event.sender.send('update-status', lastUpdateStatus);
  });
  ipcMain.on('install-update', () => {
    const updater = getAutoUpdater();
    if (updater) updater.quitAndInstall();
  });
}

function registerHotkeys() {
  // F9 locks/unlocks mouse pass-through for the chat overlay.
  try {
    globalShortcut.register('F9', () => {
      toggleLock();
    });

    globalShortcut.register('CommandOrControl+Alt+F9', () => {
      toggleLock();
    });

    // Ctrl+Alt+O to show/hide Chat overlay
    globalShortcut.register('CommandOrControl+Alt+O', () => {
      toggleOverlayVisibility();
    });
  } catch (e) {
    console.log('[Hotkeys] Erro ao registrar atalhos:', e.message);
  }
}

// Single instance lock
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    // Bring Control Panel to foreground when user opens app again
    showControlWindow();

    if (overlayWindow && !overlayWindow.isDestroyed()) {
      if (overlayWindow.isMinimized()) overlayWindow.restore();
      overlayWindow.show();
      overlayWindow.setAlwaysOnTop(true, 'screen-saver');
    } else {
      createOverlayWindow();
    }

  });

  app.whenReady().then(() => {
    // Start backend server
    try {
      require('./server.js');
    } catch (e) {
      console.log('[Server] Conectando ao servidor existente:', e.message);
    }

    setupIpc();
    registerHotkeys();

    // 1. Open the main control panel directly on startup so the system appears immediately
    showControlWindow();

    // 2. Start overlays and tray
    setTimeout(() => {
      createOverlayWindow();
      createTray();
    }, 400);

    // Download automatically on startup and while the application stays open.
    if (app.isPackaged) {
      const updater = getAutoUpdater();
      if (updater) automaticUpdates = require('./automatic-updates')(updater);
    }
  });

  app.on('before-quit', () => {
    isQuitting = true;
  });

  app.on('will-quit', () => {
    if (automaticUpdates) automaticUpdates.stop();
    saveWindowState();
    globalShortcut.unregisterAll();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
