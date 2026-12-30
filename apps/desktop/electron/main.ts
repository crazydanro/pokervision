import { join } from 'node:path';
import { autoBackup, DatabaseCorruptError, latestBackup, loadSettings, openDatabase, rebuildParticipations, rebuildSessions, restoreDatabase, type DatabaseLocation, type Db } from '@pokervision/database';
import { ImportService, listProcesses, ProcessMonitor, type Logger } from '@pokervision/import-pipeline';
import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, session } from 'electron';
import { createApi } from './api';
import type { AppEvent } from './contract';
import { createLogger } from './logger';

const devServer = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
let window: BrowserWindow | null = null;

function createWindow(): void {
  window = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#121413',
    webPreferences: { preload: join(import.meta.dirname, '../preload/index.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false },
  });
  window.once('ready-to-show', () => window?.show());
  window.on('closed', () => (window = null));
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => event.preventDefault());
  if (devServer) void window.loadURL(devServer);
  else void window.loadFile(join(import.meta.dirname, '../renderer/index.html'));
}

/** PokerVision works offline: every request that would leave the computer is cancelled. */
function blockNetwork(): void {
  const dev = devServer ? new URL(devServer).host : null;
  session.defaultSession.webRequest.onBeforeRequest((details, callback) => {
    const { protocol, host } = new URL(details.url);
    callback({ cancel: /^(https?|wss?|ftp):$/.test(protocol) && host !== dev });
  });
  // Chromium would otherwise download spelling dictionaries by itself.
  session.defaultSession.setSpellCheckerEnabled(false);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
}

/**
 * PokerStars warns players who have a tool with analysis features open next to it,
 * even when those features are disabled. Locking is therefore not enough: PokerVision
 * has to be closed. See docs/compliance.md.
 */
function leaveForPokerStars(log: Logger): void {
  log.info('PokerStars is running; PokerVision closes');
  if (Notification.isSupported()) {
    new Notification({ title: 'PokerVision is closed', body: 'It cannot be open together with PokerStars. Start it again after you close PokerStars.' }).show();
  }
  // Leaves time for the notification to be handed to Windows.
  setTimeout(() => app.quit(), 300);
  // Stored hands are safe at any point, so a slow shutdown is cut short.
  setTimeout(() => app.exit(), 5_000);
}

/** Opens the database. When it is damaged, offers the latest backup instead of starting empty. */
function openOrRecover(location: DatabaseLocation): Db | null {
  try {
    return openDatabase(location);
  } catch (error) {
    if (!(error instanceof DatabaseCorruptError)) throw error;
    const backup = latestBackup(location.backupsDir);
    const choice = dialog.showMessageBoxSync({
      type: 'error',
      message: 'The PokerVision database is damaged',
      detail: backup
        ? `The latest backup can be restored:\n${backup}\n\nThe damaged file is kept. Hands played since the backup are imported again from your PokerStars files.`
        : `No backup was found. The damaged file is:\n${location.file}`,
      buttons: backup ? ['Restore the latest backup', 'Quit'] : ['Quit'],
      cancelId: backup ? 1 : 0,
    });
    if (!backup || choice !== 0) return null;
    restoreDatabase(backup, location);
    return openDatabase(location);
  }
}

async function main(): Promise<void> {
  const data = app.getPath('userData');
  const log = createLogger(join(data, 'logs'));
  process.on('uncaughtException', (error) => log.error(`Unexpected: ${error.stack}`));
  process.on('unhandledRejection', (error) => log.error(`Unexpected: ${error instanceof Error ? error.stack : String(error)}`));
  log.info(`PokerVision ${app.getVersion()} started`);

  if ((await new ProcessMonitor(listProcesses, () => {}).check()) === 'running') return leaveForPokerStars(log);

  const location: DatabaseLocation = {
    file: join(data, 'pokervision.sqlite'),
    migrationsDir: join(import.meta.dirname, '../migrations'),
    backupsDir: join(data, 'backups'),
  };
  const db = openOrRecover(location);
  if (!db) return app.quit();
  try {
    autoBackup(db, location.backupsDir);
  } catch (error) {
    log.error(`Automatic backup failed: ${String(error)}`);
  }

  let settings = loadSettings(db);
  const send = (event: AppEvent) => window?.webContents.send(event);

  // Also covers an exit between storing hands and grouping them.
  let regroupPending = true;
  const regroup = () => {
    regroupPending = true;
    if (monitor.state !== 'stopped') return;
    regroupPending = false;
    rebuildParticipations(db);
    rebuildSessions(db, settings.sessionGapMinutes);
    send('data');
  };

  const monitor = new ProcessMonitor(listProcesses, (state) => {
    if (state === 'running') leaveForPokerStars(log);
    else log.info(state === 'stopped' ? 'PokerStars is closed' : 'PokerStars status is unknown; imports and analysis are paused');
    if (state === 'stopped') {
      if (regroupPending) regroup();
      imports.process();
    }
    send('status');
  });
  const imports: ImportService = new ImportService({
    db,
    settings: () => settings,
    checkPokerStars: () => monitor.check(),
    log,
    onStatus: () => send('status'),
    onData: () => send('data'),
  });

  let closing: Promise<void> | undefined;
  const shutdown = () =>
    (closing ??= (async () => {
      monitor.stop();
      await imports.stop();
      db.$client.close();
    })());

  const api = createApi({
    db,
    location,
    monitor,
    imports,
    log,
    window: () => window,
    settings: () => settings,
    setSettings: (next) => (settings = next),
    regroup,
    notifyData: () => send('data'),
    notifyStatus: () => send('status'),
    shutdown,
  });
  ipcMain.handle('api', (event, method: string, args: unknown) => {
    if (event.senderFrame !== window?.webContents.mainFrame) throw new Error('Refused');
    return api(method, args);
  });

  let cleaned = false;
  app.on('before-quit', (event) => {
    if (cleaned) return;
    event.preventDefault();
    void shutdown().finally(() => {
      cleaned = true;
      app.quit();
    });
  });

  blockNetwork();
  createWindow();
  monitor.start();
  await imports.start();
}

// Requests made by Chromium itself do not pass through the filter in blockNetwork, so no host name resolves either.
app.commandLine.appendSwitch('host-resolver-rules', 'MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1');
app.commandLine.appendSwitch('disable-component-update');
// A system proxy would resolve names on its own, so it is replaced by an address where nothing listens.
app.commandLine.appendSwitch('proxy-server', 'http://127.0.0.1:9');
app.commandLine.appendSwitch('proxy-bypass-list', 'localhost;127.0.0.1');
app.setAppUserModelId('app.pokervision.desktop');
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (window?.isMinimized()) window.restore();
    window?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  if (app.isPackaged) Menu.setApplicationMenu(null);
  app
    .whenReady()
    .then(main)
    .catch((error: unknown) => {
      dialog.showErrorBox('PokerVision could not start', error instanceof Error ? error.message : String(error));
      app.exit(1);
    });
}
