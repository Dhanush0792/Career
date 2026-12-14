requireAuth();
renderNav(document.getElementById('main-nav'), 'autofill-lab.html');

const consoleBox = document.getElementById('console');
function addLog(text, cls = '') {
  const line = document.createElement('div');
  line.className = 'console-line ' + cls;
  line.textContent = text;
  consoleBox.appendChild(line);
  consoleBox.scrollTop = consoleBox.scrollHeight;
}

// Built-in portal maps (fallback if server maps not available)
const BUILT_IN_PORTAL_MAPS = {
  generic: {
    tier: 'Generic',
    fields: {
      fullName:   ['input[name*="name"]', 'input[placeholder*="name" i]', '#name', '#fullName'],
      firstName:  ['input[name*="first"]', '#firstName', 'input[placeholder*="first" i]'],
      lastName:   ['input[name*="last"]', '#lastName', 'input[placeholder*="last" i]'],
      email:      ['input[type="email"]', 'input[name*="email"]', '#email'],
      phone:      ['input[type="tel"]', 'input[name*="phone"]', '#phone'],
      address:    ['input[name*="address"]', 'textarea[name*="address"]', '#address'],
      city:       ['input[name*="city"]', '#city'],
      state:      ['input[name*="state"]', 'select[name*="state"]', '#state'],
      country:    ['input[name*="country"]', 'select[name*="country"]', '#country'],
      zip:        ['input[name*="zip"]', 'input[name*="postal"]', '#zip'],
      linkedin:   ['input[name*="linkedin"]', 'input[placeholder*="linkedin" i]'],
      portfolio:  ['input[name*="portfolio"]', 'input[name*="website"]'],
      summary:    ['textarea[name*="summary"]', 'textarea[name*="cover"]', '#summary'],
    }
  },
  linkedin: {
    tier: 'Tier 1',
    fields: {
      fullName:   ['input.artdeco-text-input--input[name="name"]'],
      email:      ['input[name="email"]', '#ember-email'],
      phone:      ['input[name="phoneNumber"]'],
      address:    ['input[name="location"]'],
      linkedin:   ['input[name="linkedInUrl"]'],
      summary:    ['textarea[name="summary"]', '.jobs-easy-apply-form-element textarea'],
    }
  },
  naukri: {
    tier: 'Tier 1',
    fields: {
      fullName:   ['input#name', 'input[name="fullName"]'],
      email:      ['input#email', 'input[name="email"]'],
      phone:      ['input#mobile', 'input[name="mobile"]'],
      city:       ['input#city', 'input[name="city"]'],
      skills:     ['input#keyskills', 'input[name="keyskills"]'],
      experience: ['select#experience', 'input[name="experienceId"]'],
      targetRole: ['input[name="designation"]', 'input#designation'],
    }
  },
  greenhouse: {
    tier: 'Tier 1',
    fields: {
      firstName:  ['input#first_name'],
      lastName:   ['input#last_name'],
      email:      ['input#email'],
      phone:      ['input#phone'],
      address:    ['input#job_application_location'],
      linkedin:   ['input#job_application_urls_url_linkedin_url'],
      portfolio:  ['input#job_application_urls_url_portfolio_url'],
      github:     ['input#job_application_urls_url_github_url'],
    }
  },
  workday: {
    tier: 'Tier 1',
    fields: {
      firstName:  ['input[data-automation-id="firstName"]'],
      lastName:   ['input[data-automation-id="lastName"]'],
      email:      ['input[data-automation-id="email"]'],
      phone:      ['input[data-automation-id="phone"]'],
      address:    ['input[data-automation-id="addressLine1"]'],
      city:       ['input[data-automation-id="city"]'],
      state:      ['input[data-automation-id="stateProvinceCode"]'],
      zip:        ['input[data-automation-id="postalCode"]'],
      country:    ['select[data-automation-id="country"]'],
    }
  },
  lever: {
    tier: 'Tier 1',
    fields: {
      fullName:   ['input[name="name"]'],
      email:      ['input[name="email"]'],
      phone:      ['input[name="phone"]'],
      address:    ['input[name="location"]'],
      linkedin:   ['input[name="urls[LinkedIn]"]'],
      portfolio:  ['input[name="urls[Portfolio]"]'],
      github:     ['input[name="urls[GitHub]"]'],
    }
  },
  ashby: {
    tier: 'Tier 1',
    fields: {
      firstName:  ['input[name="firstName"]', 'input[placeholder*="First" i]'],
      lastName:   ['input[name="lastName"]', 'input[placeholder*="Last" i]'],
      email:      ['input[name="email"]', 'input[type="email"]'],
      phone:      ['input[name="phone"]'],
      linkedin:   ['input[name="linkedinProfile"]', 'input[placeholder*="linkedin" i]'],
      portfolio:  ['input[name="website"]', 'input[placeholder*="portfolio" i]'],
    }
  },
  wellfound: {
    tier: 'Tier 2',
    fields: {
      fullName:   ['input[name="name"]', 'input[placeholder*="name" i]'],
      email:      ['input[name="email"]', 'input[type="email"]'],
      phone:      ['input[name="phone"]'],
      linkedin:   ['input[placeholder*="linkedin" i]'],
      portfolio:  ['input[placeholder*="portfolio" i]'],
    }
  },
  internshala: {
    tier: 'Tier 2',
    fields: {
      fullName:   ['input#name', 'input[name="name"]'],
      email:      ['input#email', 'input[name="email"]'],
      phone:      ['input#contact', 'input[name="contact"]'],
      city:       ['input#city'],
      college:    ['input#institution', 'input[name="college_name"]'],
      skills:     ['input#key_skills', 'textarea[name="skills"]'],
    }
  },
};

const PROFILE_DISPLAY_FIELDS = [
  ['fullName', 'Full Name'], ['email', 'Email'], ['phone', 'Phone'],
  ['targetRole', 'Target Role'], ['headline', 'Headline'], ['city', 'City'],
  ['country', 'Country'], ['skills', 'Skills'], ['linkedin', 'LinkedIn'],
  ['github', 'GitHub'], ['portfolio', 'Portfolio'], ['college', 'College'],
];

let currentProfile = {};
let profileLoaded = false;
const catalogMaps = Object.fromEntries(JXAPortalSupport.portals.map(portal => [
  portal.name.toLowerCase(), {
    tier: portal.name === 'Ashby' ? 'Mapped' : 'Form-based',
    label: portal.name, notes: portal.note, fields: JXAPortalSupport.fields(portal.name)
  }
]));
function combineLabMaps(remote = {}) {
  const maps = { ...catalogMaps };
  for (const [name, map] of Object.entries({ ...BUILT_IN_PORTAL_MAPS, ...remote })) {
    const key = name.toLowerCase();
    if (!map || typeof map !== 'object') continue;
    maps[key] = { ...maps[key], ...map, fields: map.fields || (map.tier ? maps[key]?.fields : map) };
  }
  return maps;
}
let currentMaps = combineLabMaps();
let activePortal = null;

// Load profile + portal maps
function init() {
  renderPortalList();
  const cached = getCachedProfileState()?.profile;
  if (cached && Object.keys(cached).length && !cached.encryptedBlob) updateLabProfile(cached);
  loadProfile().then(state => {
    if (state?.profile && !state.profile.encryptedBlob) updateLabProfile(state.profile);
    else if (!cached || cached.encryptedBlob) document.getElementById('profile-snap').textContent = 'Profile unavailable. Open Career Profile to check sync.';
  }).catch(() => {
    if (!cached || cached.encryptedBlob) document.getElementById('profile-snap').textContent = 'Could not load your profile. Reload to retry.';
  });
  refreshLabMaps();
}

function updateLabProfile(profile) {
  profileLoaded = true;
  currentProfile = profile;
  renderProfileSnap(profile);
  if (activePortal) renderFieldMap(activePortal);
}

async function refreshLabMaps() {
  try {
    const res = await fetch((typeof SYNC_API !== 'undefined' ? SYNC_API : 'https://jobxapply-backend.onrender.com/api') + '/maps', { signal: AbortSignal.timeout(10000) });
    if (res.ok) {
      const data = await res.json();
      if (data?.maps && typeof data.maps === 'object') {
        currentMaps = combineLabMaps(data.maps);
        renderPortalList();
        if (activePortal) renderFieldMap(activePortal);
        addLog('[MAPS] Portal maps loaded from server. ' + Object.keys(currentMaps).length + ' portals.', 'info');
      }
    }
  } catch (_) {
    addLog('[MAPS] Using built-in portal maps (server offline).', 'warn');
  }

}

function escapeLabText(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value ?? '').replace(/[&<>"']/g, character => entities[character]);
}

function renderProfileSnap(profile) {
  const snap = document.getElementById('profile-snap');
  snap.innerHTML = PROFILE_DISPLAY_FIELDS.map(([key, label]) => {
    const val = profile[key];
    const hasVal = val && String(val).trim().length > 0;
    const display = hasVal ? String(val).slice(0, 40) + (String(val).length > 40 ? '...' : '') : 'Not set';
    return `<div class="profile-row">
      <span class="profile-row__label">${label}</span>
      <span class="profile-row__val ${hasVal ? '' : 'empty'}">${escapeLabText(display)}</span>
    </div>`;
  }).join('');
}

function renderPortalList() {
  const list = document.getElementById('portal-list');
  const portals = Object.keys(currentMaps);
  if (portals.length === 0) {
    list.innerHTML = '<div class="console-line">No portals available.</div>';
    return;
  }
  list.replaceChildren();
  for (const key of portals) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'portal-item';
    button.setAttribute('aria-pressed', 'false');
    const name = document.createElement('span');
    name.textContent = currentMaps[key].label || key.charAt(0).toUpperCase() + key.slice(1);
    const tier = document.createElement('span');
    tier.className = 'portal-tier';
    tier.textContent = currentMaps[key].tier || 'Generic';
    button.append(name, tier);
    button.addEventListener('click', () => {
      for (const item of list.querySelectorAll('.portal-item')) {
        item.classList.toggle('active', item === button);
        item.setAttribute('aria-pressed', String(item === button));
      }
      activePortal = key;
      renderFieldMap(activePortal);
    });
    list.append(button);
  }
}

function renderFieldMap(portalKey) {
  const wrap = document.getElementById('field-map-wrap');
  const map = currentMaps[portalKey];
  if (!map) {
    wrap.innerHTML = '<div class="empty-state"><div class="empty-state__label">Portal not found</div></div>';
    return;
  }

  const fields = map.fields || {};
  const keys = Object.keys(fields);
  if (keys.length === 0) {
    wrap.innerHTML = '<div class="empty-state"><div class="empty-state__label">No mappings defined for this portal</div></div>';
    return;
  }

  let filledCount = 0;
  const rows = keys.map(fieldKey => {
    const selectors = Array.isArray(fields[fieldKey]) ? fields[fieldKey] : [String(fields[fieldKey])];
    const profileVal = currentProfile[fieldKey];
    const hasVal = profileVal && String(profileVal).trim().length > 0;
    if (hasVal) filledCount++;
    const displayVal = hasVal ? String(profileVal).slice(0, 60) + (String(profileVal).length > 60 ? '...' : '') : profileLoaded ? 'Not in profile' : '—';
    return `<tr>
      <td class="field-label">${escapeLabText(fieldKey)}</td>
      <td><span class="field-selector-chip" title="${escapeLabText(selectors[0])}">${escapeLabText(selectors[0])}</span></td>
      <td class="${hasVal ? 'field-value' : 'field-missing'}">${escapeLabText(displayVal)}</td>
    </tr>`;
  }).join('');

  const pct = Math.round((filledCount / keys.length) * 100);
  const circumference = 2 * Math.PI * 30;
  const offset = circumference - (pct / 100) * circumference;
  const ringClass = pct >= 70 ? 'good' : (pct < 40 ? 'warn' : '');
  const portalName = map.label || portalKey.charAt(0).toUpperCase() + portalKey.slice(1);

  document.getElementById('coverage-label').textContent = profileLoaded ? `${pct}% covered` : "Coverage pending";
  const heroPill = document.getElementById('hero-coverage-pill');
  if (heroPill) heroPill.textContent = profileLoaded ? `${portalName}: ${pct}% coverage` : portalName;

  wrap.innerHTML = `
    <div class="coverage-summary">
      <div class="coverage-ring-wrap">
        <svg class="coverage-ring-svg" viewBox="0 0 76 76">
          <circle class="coverage-ring-track" cx="38" cy="38" r="30"></circle>
          <circle class="coverage-ring-fill ${ringClass}" cx="38" cy="38" r="30"
            stroke-dasharray="${circumference.toFixed(1)}"
            stroke-dashoffset="${offset.toFixed(1)}"></circle>
        </svg>
        <div class="coverage-ring-center">${profileLoaded ? pct + "%" : "—"}</div>
      </div>
      <div class="coverage-meta">
        <div class="coverage-meta__title">${escapeLabText(portalName)} Profile Coverage</div>
        ${map.notes ? `<div class="coverage-meta__sub">${escapeLabText(map.notes)}</div>` : ""}
        <div class="coverage-meta__sub">${profileLoaded ? `${filledCount} of ${keys.length} mapped fields have profile data` : "Waiting for profile data"}</div>
        <div class="coverage-bar"><div class="coverage-fill ${pct >= 70 ? 'good' : ''}" style="width:${pct}%"></div></div>
      </div>
    </div>
    <div style="overflow-x:auto;">
      <table class="field-table">
        <thead><tr><th>Profile Field</th><th>CSS Selector</th><th>Your Value</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;

  if (profileLoaded) addLog(`[MAP] ${portalKey}: ${filledCount}/${keys.length} fields covered (${pct}%).`, pct >= 70 ? 'success' : 'info');
}

init();

// Listen for live profile updates via SSE
document.addEventListener('jobxapply:profile', (e) => {
  const profile = getCachedProfileState()?.profile;
  if (profile && !profile.encryptedBlob) updateLabProfile(profile);
  addLog('[SSE] Profile updated via live sync.', 'success');
});
connectSSE();
