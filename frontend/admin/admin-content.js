renderAdminNav('content.html');
let currentPresets = {};

document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

if (window.location.hash === '#cms') document.querySelector('.tab-btn[data-tab="cms"]').click();
if (window.location.hash === '#seo' || window.location.hash === '#legal') document.querySelector('.tab-btn[data-tab="seo"]').click();

verifyAdminAccess(() => {
  loadBannerAndFlags();
  loadRolePresets();
  loadCms();
  loadPageEditor();
  loadSeoAndLegal();
});

async function loadBannerAndFlags() {
  try {
    const [bRes, fRes] = await Promise.all([adminFetch('/admin/banner'), adminFetch('/admin/features')]);
    if (bRes.ok) {
      const b = (await bRes.json()).banner || {};
      document.getElementById('banner-text').value = b.text || '';
      document.getElementById('banner-severity').value = b.severity || 'info';
      document.getElementById('banner-active').checked = !!b.active;
      for (const [field, id] of Object.entries(bannerFields)) document.getElementById(id).value = b[field] || '';
      renderBannerPreview();
    }
    if (fRes.ok) {
      const flags = (await fRes.json()).features || {};
      document.getElementById('features-list').innerHTML = Object.entries(flags).map(([k, v]) => `
        <label style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:var(--bg);border:1px solid var(--hair);border-radius:10px;cursor:pointer;">
          <span style="font-family:var(--m);font-size:12.5px;">${escHtml(k)}</span>
          <input type="checkbox" ${v ? 'checked' : ''} data-toggle-feature="${escHtml(k)}">
        </label>
      `).join('') || '<div class="empty-state">No feature flags returned.</div>';
    }
  } catch (_) {}
}

const bannerFields = { imageUrl: 'banner-image-url', imageAlt: 'banner-image-alt', linkUrl: 'banner-link-url', linkLabel: 'banner-link-label' };
function bannerHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch (_) { return ''; }
}
function renderBannerPreview() {
  const get = id => document.getElementById(id).value;
  document.getElementById('banner-preview-text').textContent = get('banner-text') || 'Your dashboard announcement';
  const image = document.getElementById('banner-preview-image');
  const src = bannerHttps(get('banner-image-url'));
  image.hidden = !src;
  if (src) image.src = src;
  else image.removeAttribute('src');
  image.alt = get('banner-image-alt');
  const link = document.getElementById('banner-preview-link');
  const href = bannerHttps(get('banner-link-url'));
  link.hidden = !href || !get('banner-link-label');
  if (href) link.href = href;
  else link.removeAttribute('href');
  link.textContent = get('banner-link-label');
}
for (const id of ['banner-text', ...Object.values(bannerFields)]) document.getElementById(id).addEventListener('input', renderBannerPreview);
renderBannerPreview();

async function saveBanner() {
  try {
  const res = await adminFetch('/admin/banner', {
    method: 'POST',
    body: JSON.stringify({
      text: document.getElementById('banner-text').value,
      severity: document.getElementById('banner-severity').value,
      active: document.getElementById('banner-active').checked,
      ...Object.fromEntries(Object.entries(bannerFields).map(([field, id]) => [field, document.getElementById(id).value.trim()]))
    })
  });
  const result = await res.json().catch(() => ({}));
  showToast(res.ok ? 'Dashboard banner updated' : result.error || 'Could not update the dashboard banner.', res.ok ? 'success' : 'error');
  } catch (_) { showToast('Could not reach the banner service. Try again.', 'error'); }
}

async function toggleFeature(feature, enabled) {
  const res = await adminFetch('/admin/features', {
    method: 'POST',
    body: JSON.stringify({ feature, enabled })
  });
  showToast(res.ok ? `${feature} ${enabled ? 'enabled' : 'disabled'}` : 'Could not update this feature. The saved state was restored.', res.ok ? 'info' : 'error');
  if (!res.ok) await loadBannerAndFlags();
}

async function loadRolePresets() {
  try {
    const res = await adminFetch('/admin/role-presets');
    if (!res.ok) return;
    currentPresets = (await res.json()).presets || {};
    const tbody = document.getElementById('presets-tbody');
    const entries = Object.entries(currentPresets);
    tbody.innerHTML = entries.length ? entries.map(([k, p]) => `
      <tr>
        <td><code>${escHtml(k)}</code></td>
        <td><strong>${escHtml(p.name || k)}</strong></td>
        <td style="font-size:12px;color:var(--mut);">${escHtml((p.keywords || []).slice(0, 6).join(', '))}</td>
        <td>
          <button type="button" class="btn btn-secondary btn-sm" data-edit-preset="${escHtml(k)}">Edit</button>
          <button type="button" class="btn btn-danger btn-sm" data-delete-preset="${escHtml(k)}">Delete</button>
        </td>
      </tr>
    `).join('') : '<tr><td colspan="4" class="empty-state">No presets found.</td></tr>';
  } catch (_) {}
}

function openNewPreset() {
  document.getElementById('preset-key').disabled = false;
  document.getElementById('preset-key').value = '';
  document.getElementById('preset-name').value = '';
  document.getElementById('preset-keywords').value = '';
  document.getElementById('preset-skills').value = '';
  document.getElementById('preset-form-box').style.display = 'block';
}

function editPreset(key) {
  const p = currentPresets[key];
  if (!p) return;
  document.getElementById('preset-key').value = key;
  document.getElementById('preset-key').disabled = true;
  document.getElementById('preset-name').value = p.name || '';
  document.getElementById('preset-keywords').value = (p.keywords || []).join(', ');
  document.getElementById('preset-skills').value = (p.skills || []).join(', ');
  document.getElementById('preset-form-box').style.display = 'block';
}

async function saveRolePreset() {
  const key = document.getElementById('preset-key').value.trim().toLowerCase();
  const name = document.getElementById('preset-name').value.trim();
  const keywords = document.getElementById('preset-keywords').value.split(',').map(s => s.trim()).filter(Boolean);
  const skills = document.getElementById('preset-skills').value.split(',').map(s => s.trim()).filter(Boolean);
  if (!key || !name) return showToast('Key and name required', 'error');
  const res = await adminFetch('/admin/role-presets', { method: 'POST', body: JSON.stringify({ key, name, keywords, skills }) });
  if (res.ok) { showToast('Preset saved', 'success'); document.getElementById('preset-form-box').style.display = 'none'; loadRolePresets(); }
  else showToast('Failed to save preset', 'error');
}

async function deletePreset(key) {
  if (!confirm(`Delete preset '${key}'?`)) return;
  const res = await adminFetch(`/admin/role-presets/${encodeURIComponent(key)}`, { method: 'DELETE' });
  if (res.ok) { showToast('Preset deleted', 'info'); loadRolePresets(); }
}

async function loadCms() {
  const status = document.getElementById("cms-status");
  try {
    const res = await adminFetch("/admin/cms");
    if (!res.ok) throw new Error();
    const data = await res.json();
    const settings = data.cms?.maintenance;
    if (!settings || typeof settings.active !== "boolean") throw new Error();
    document.getElementById("maint-active").checked = settings.active;
    document.getElementById("maint-msg").value = settings.message || "";
    document.getElementById("save-cms").disabled = false;
    status.textContent = settings.active ? "Maintenance is active." : "Maintenance is off.";
  } catch {
    status.textContent = "Could not load maintenance settings. Refresh before making changes.";
  }
}

async function saveCms() {
  const button = document.getElementById('save-cms');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  try {
    const res = await adminFetch('/admin/cms', {
      method: 'POST',
      body: JSON.stringify({
        maintenance: {
          active: document.getElementById('maint-active').checked,
          message: document.getElementById('maint-msg').value
        }
      })
    });
    const data = await res.json().catch(() => ({}));
    showToast(res.ok ? 'Maintenance settings published' : data.error || 'Failed to save maintenance settings',
      res.ok ? 'success' : 'error');
    if (res.ok) {
      document.getElementById('cms-status').textContent = document.getElementById('maint-active').checked
        ? 'Maintenance is active.' : 'Maintenance is off.';
    }
  } catch {
    showToast('Could not reach the CMS. Try again.', 'error');
  } finally {
    if (button) button.disabled = false;
  }
}

document.getElementById("seo-check-page").addEventListener("click", async event => {
  const button = event.currentTarget;
  const status = document.getElementById("seo-page-status");
  const details = document.getElementById("seo-page-details");
  const path = document.getElementById("seo-public-page").value;
  if (!["/", "/features.html", "/pricing.html", "/extension-setup.html"].includes(path)) return;
  button.disabled = true;
  details.replaceChildren();
  status.textContent = "Checking the published HTML…";
  try {
    const response = await fetch(path, { cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error(`Page returned HTTP ${response.status}.`);
    const html = new DOMParser().parseFromString(await response.text(), "text/html");
    const metadata = [
      ["Title", html.title],
      ["Description", html.querySelector('meta[name="description"]')?.content],
      ["Canonical", html.querySelector('link[rel="canonical"]')?.getAttribute("href")],
      ["Robots", response.headers.get("X-Robots-Tag") || html.querySelector('meta[name="robots"]')?.content || "Default indexing rules"],
      ["Social image", html.querySelector('meta[property="og:image"]')?.content]
    ];
    for (const [name, value] of metadata) {
      const label = document.createElement("dt");
      const text = document.createElement("dd");
      label.textContent = name;
      text.textContent = value || "Missing";
      details.append(label, text);
    }
    status.textContent = "Published HTML checked.";
  } catch (error) {
    status.textContent = error.name === "TimeoutError" ? "The page check timed out." : error.message;
  } finally {
    button.disabled = false;
  }
});

const pageFields = ["heading", "introduction", "title", "description"];
const publicPageUrls = { home: "/", features: "/features.html", pricing: "/pricing.html" };
const pageInput = key => document.getElementById("site-" + key);
const currentDraft = () => Object.fromEntries(pageFields.map(key => [key, pageInput(key).value.trim()]));
let pageState;
let pageRequest = 0;
let pageBusy = false;

function renderPageEditor() {
  const ready = Boolean(pageState) && !pageBusy;
  document.getElementById("page-draft-fields").disabled = !ready;
  document.getElementById("page-save").disabled = !ready;
  document.getElementById("page-publish").disabled = !ready || !pageState?.draft ||
    pageFields.some(key => currentDraft()[key] !== pageState.draft[key]);
  document.getElementById("page-rollback").disabled = !ready;
  document.getElementById("site-page").disabled = pageBusy;
  const preview = document.getElementById("page-preview");
  preview.replaceChildren(...Object.entries(currentDraft()).map(([label, value]) => {
    const row = document.createElement("p");
    row.textContent = `${label[0].toUpperCase() + label.slice(1)}: ${value || "Bundled page text"}`;
    return row;
  }));
}

async function loadPageEditor(message = "") {
  const request = ++pageRequest;
  const page = document.getElementById("site-page").value;
  const status = document.getElementById("page-editor-status");
  pageState = undefined;
  status.textContent = "Loading page settings…";
  renderPageEditor();
  try {
    const response = await adminFetch(`/admin/public-page?page=${page}`);
    const state = await response.json();
    if (!response.ok) throw new Error(state.error || "Could not load page settings.");
    if (request !== pageRequest) return;
    pageState = state;
    for (const key of pageFields) pageInput(key).value = state.draft?.[key] || "";
    const options = (state.revisions || []).map(item =>
      new Option(new Date(item.createdAt).toLocaleString() + " · " + item.reason, item.id));
    document.getElementById("page-revision").replaceChildren(new Option("Bundled page defaults", "default"), ...options);
    status.textContent = message || (state.draft ? "Draft loaded." : "No draft saved for this page.");
  } catch (error) {
    if (request === pageRequest) status.textContent = error.message || "Could not load page settings.";
  } finally {
    if (request === pageRequest) renderPageEditor();
  }
}

async function changePagePublication(action) {
  if (!pageState || pageBusy) return;
  if (action !== "draft" && !confirm(action === "publish" ? "Publish the saved draft to the public page?" : "Restore the selected public version?")) return;
  const page = document.getElementById("site-page").value;
  const status = document.getElementById("page-editor-status");
  pageBusy = true;
  renderPageEditor();
  try {
    const response = await adminFetch(`/admin/public-page?page=${page}`, {
      method: "POST",
      body: JSON.stringify({
        action, revision: pageState.revision, content: currentDraft(),
        restore: document.getElementById("page-revision").value
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not save page settings.");
    let message = "Draft saved. The public page is unchanged.";
    if (action !== "draft") {
      message = "Publication saved. Check the public page after rollout.";
      const published = result.published || {};
      if (Object.values(published).some(Boolean)) {
        const observed = await fetch(publicPageUrls[page], { cache: "no-store", signal: AbortSignal.timeout(10000) }).catch(() => null);
        if (observed?.ok) {
          const html = new DOMParser().parseFromString(await observed.text(), "text/html");
          const actual = {
            heading: html.querySelector("[data-published-heading]")?.textContent,
            introduction: html.querySelector("[data-published-introduction]")?.textContent,
            title: html.title, description: html.querySelector('meta[name="description"]')?.content
          };
          if (pageFields.every(key => !published[key] || published[key] === actual[key])) {
            message = "Published content verified on the public page.";
          }
        }
      }
    }
    await loadPageEditor(message);
  } catch (error) {
    status.textContent = error.message || "Could not save page settings.";
  } finally {
    pageBusy = false;
    renderPageEditor();
  }
}

document.getElementById("site-page").addEventListener("change", () => loadPageEditor());
document.getElementById("page-reload").addEventListener("click", () => { if (!pageBusy) loadPageEditor(); });
document.getElementById("page-draft-form").addEventListener("input", renderPageEditor);
document.getElementById("page-draft-form").addEventListener("submit", event => {
  event.preventDefault();
  changePagePublication("draft");
});
document.getElementById("page-publish").addEventListener("click", () => changePagePublication("publish"));
document.getElementById("page-rollback").addEventListener("click", () => changePagePublication("rollback"));

async function loadDiscoveryFiles() {
  const status = document.getElementById("discovery-status");
  try {
    const res = await adminFetch("/admin/llms-config");
    if (!res.ok) throw new Error();
    const data = await res.json();
    document.getElementById("discovery-brief").value = data.llmsTxt || "";
    document.getElementById("discovery-full").value = data.llmsFullTxt || "";
    for (const control of document.querySelectorAll("#discovery-form [disabled]")) control.disabled = false;
    status.textContent = data.revision ? `Last saved ${new Date(data.revision).toLocaleString()}` : "Using the default discovery files.";
  } catch {
    status.textContent = "Could not load the discovery files. Refresh this page to retry.";
  }
}

document.getElementById("discovery-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("discovery-publish");
  const status = document.getElementById("discovery-status");
  if (button.disabled || !confirm("Publish both discovery files to the public website?")) return;
  button.disabled = true;
  status.textContent = "Saving discovery revision…";
  const expected = {
    llmsTxt: document.getElementById("discovery-brief").value,
    llmsFullTxt: document.getElementById("discovery-full").value
  };
  try {
    const response = await adminFetch("/admin/llms-config", { method: "POST", body: JSON.stringify(expected) });
    if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "Could not save discovery files.");
    status.textContent = "Saved. Checking the public files…";
    const matches = await Promise.all([["/llms.txt", expected.llmsTxt], ["/llms-full.txt", expected.llmsFullTxt]].map(async ([url, value]) => {
      const published = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      return published.ok && (await published.text()).replace(/\r\n/g, "\n") === value.replace(/\r\n/g, "\n");
    })).catch(() => []);
    status.textContent = matches.length === 2 && matches.every(Boolean) ? "Published and verified on the public website."
      : "Revision saved. The public files have not yet returned the new content.";
  } catch (error) {
    status.textContent = error.message || "Could not save discovery files.";
  } finally {
    button.disabled = false;
  }
});

async function loadSeoAndLegal() {
  void loadDiscoveryFiles();
  try {
    const [lRes, cRes] = await Promise.all([adminFetch('/admin/legal'), adminFetch('/admin/communications')]);
    const legal = lRes.ok ? await lRes.json() : {};
    const comms = cRes.ok ? await cRes.json() : {};
    document.getElementById('legal-box').textContent = JSON.stringify({ legal, communications: comms }, null, 2);
  } catch (_) { document.getElementById('legal-box').textContent = 'Unavailable'; }
}

document.addEventListener("DOMContentLoaded", function () {
  var sb = document.getElementById("btn-save-banner");
  if (sb) sb.addEventListener("click", saveBanner);
  var op = document.getElementById("btn-open-new-preset");
  if (op) op.addEventListener("click", openNewPreset);
  var sp = document.getElementById("btn-save-role-preset");
  if (sp) sp.addEventListener("click", saveRolePreset);
  var cp = document.getElementById("btn-cancel-role-preset");
  if (cp) cp.addEventListener("click", function () { document.getElementById("preset-form-box").style.display = "none"; });
  var sc = document.getElementById("save-cms");
  if (sc) sc.addEventListener("click", saveCms);
  document.addEventListener("change", function (e) {
    var tf = e.target && e.target.closest && e.target.closest("[data-toggle-feature]");
    if (tf) toggleFeature(tf.dataset.toggleFeature, tf.checked);
  });
  document.addEventListener("click", function (e) {
    var ep = e.target && e.target.closest && e.target.closest("[data-edit-preset]");
    if (ep) { editPreset(ep.dataset.editPreset); return; }
    var dp = e.target && e.target.closest && e.target.closest("[data-delete-preset]");
    if (dp) deletePreset(dp.dataset.deletePreset);
  });
});
