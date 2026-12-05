// JobXApply service worker (Manifest V3).
// Keeps the extension light: it only sets defaults on install and handles the keyboard shortcut.
importScripts('lib/runner.js');

chrome.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason !== 'install') return;
  const { jxProfile } = await chrome.storage.local.get('jxProfile');
  if (!jxProfile) await chrome.storage.local.set({ jxProfile: {} });
});

// Alt+Shift+F (change it at chrome://extensions/shortcuts)
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'autofill') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/^https?:/.test(tab.url || '')) return;
  try {
    const rows = await JXRun.fill(tab.id);
    const filled = rows.filter((r) => r.status === 'filled').length;
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: '#635BFF' });
    await chrome.action.setBadgeText({ tabId: tab.id, text: String(filled) });
    setTimeout(() => chrome.action.setBadgeText({ tabId: tab.id, text: '' }), 4000);
  } catch (err) {
    console.warn('JobXApply: could not autofill this page', err);
  }
});
