// Keep checks serialized and leave a downloaded update ready until the app exits.
module.exports = function startAutomaticUpdates(updater, timers = globalThis) {
  let busy = false;
  let downloading = false;
  let ready = false;
  let stopped = false;
  updater.autoDownload = true;
  updater.autoInstallOnAppQuit = true;
  updater.on('update-available', () => { downloading = true; });
  updater.on('update-downloaded', () => { downloading = false; ready = true; });
  updater.on('error', () => { downloading = false; });
  async function check() {
    if (stopped || busy || downloading || ready) return;
    busy = true;
    try { await updater.checkForUpdates(); }
    catch (error) { console.log('[AutoUpdater]', error.message); }
    finally { busy = false; }
  }
  const startup = timers.setTimeout(check, 7000);
  const interval = timers.setInterval(check, 15 * 60 * 1000);
  return {
    check,
    stop() {
      stopped = true;
      timers.clearTimeout(startup);
      timers.clearInterval(interval);
    }
  };
};
