// Shared by the popup and the service worker.
// Injects the content scripts on demand (no always-on scripts, so only activeTab is needed),
// then calls window.JX inside every frame and merges the results.
self.JXRun = (() => {
  const FILES = ['content/matcher.js', 'content/portals.js', 'content/content.js'];

  async function inject(tabId) {
    try {
      await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, files: FILES });
    } catch (e) {
      // Some frames may not be reachable. Fall back to the top frame only.
      await chrome.scripting.executeScript({ target: { tabId }, files: FILES });
    }
  }

  async function run(tabId, func, args) {
    await inject(tabId);
    const results = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func, args: args || [] });
    return results.flatMap((r) => r.result || []);
  }

  const getProfile = async () => (await chrome.storage.local.get('jxProfile')).jxProfile || {};
  const saveProfile = (jxProfile) => chrome.storage.local.set({ jxProfile });
  // Resume: { name, type, size, data } where data is base64. Kept under 4 MB by the popup.
  const getResume = async () => (await chrome.storage.local.get('jxResume')).jxResume || null;
  const saveResume = (jxResume) => chrome.storage.local.set({ jxResume });
  const clearResume = () => chrome.storage.local.remove('jxResume');

  return {
    getProfile, saveProfile, getResume, saveResume, clearResume,
    scan: async (tabId) => run(tabId, (has) => (window.JX ? window.JX.scan(has) : []), [!!(await getResume())]),
    fill: async (tabId) => run(tabId, (p, r) => (window.JX ? window.JX.fill(p, r) : []), [await getProfile(), await getResume()]),
  };
})();
