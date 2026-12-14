if(typeof requireAuth === 'function') requireAuth();
if(typeof renderNav === 'function') renderNav(document.getElementById('main-nav'), 'jobs.html');

let userProfile = null;

async function fetchUserProfile() {
  try {
    const rawState = localStorage.getItem('jxa_local_state');
    if (rawState) {
      const parsed = JSON.parse(rawState);
      const activeId = parsed.activeProfileId || "default";
      userProfile = parsed.profile || (parsed.profiles && parsed.profiles[activeId]) || {};
    } else {
      userProfile = JSON.parse(localStorage.getItem('jxa_local_profile') || '{}');
    }
  } catch (e) {
    userProfile = {};
  }
}

async function searchJobs() {
  await fetchUserProfile();
  
  const q = document.getElementById("search-q").value.trim();
  const l = document.getElementById("search-l").value.trim();
  const matchFilter = document.getElementById("filter-match").value;
  const portalFilter = document.getElementById("filter-portal").value;
  
  const container = document.getElementById("jobs-container");
  const recsContainer = document.getElementById("recs-container");
  const recsSection = document.getElementById("recs-section");
  
  container.innerHTML = `
    <div class="empty-state">
      <div class="empty-state__label" style="color:#635BFF">Searching...</div>
      <div class="empty-state__hint">Querying database adapters and live integrations.</div>
    </div>
  `;

  recsSection.style.display = "none";
  recsContainer.innerHTML = "";

  try {
    const token = localStorage.getItem("jxa_token") || "";
    const headers = {};
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    const response = await fetch(`${(window.location.hostname==='localhost'||window.location.hostname==='127.0.0.1')?'http://localhost:8787':'https://jobxapply-backend.onrender.com'}/api/jobs/search?q=${encodeURIComponent(q)}&l=${encodeURIComponent(l)}`, { headers });
    const data = await response.json();

    if (!response.ok) throw new Error('Job search failed: ' + response.status);

    if (data.unavailable || data.source === 'local_database') {
      container.innerHTML = '<div class="empty-state" style="padding:36px 24px;text-align:center;"><h3 style="margin:0 0 8px;color:#0A2540;">Live Job Discovery Is Not Connected</h3><p style="color:#33465C;max-width:520px;margin:0 auto 18px;">External job-board aggregation is not enabled in this environment, and sample placeholder listings are hidden. Browse jobs directly on your preferred portals, use the JobXApply extension to autofill, and track every application in your Tracker.</p><div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;"><a href="tracker.html" class="jxa-btn jxa-btn-primary jxa-btn-sm">Open Application Tracker &rarr;</a><a href="portals.html" class="jxa-btn jxa-btn-secondary jxa-btn-sm">View Supported Portals</a></div></div>';
      return;
    }
    if (response.ok && data.jobs && data.jobs.length > 0) {
      
      // Calculate matching scores and map
      let jobs = data.jobs.map(job => {
        const required = job.skillsRequired || [];
        let matched = [];
        let score = 0;

        if (userProfile && userProfile.skills && required.length > 0) {
          const skills = Array.isArray(userProfile.skills) ? userProfile.skills : userProfile.skills.split(',');
          const profileSkills = skills.map(skill => String(skill).trim().toLowerCase());
          matched = required.filter(s => profileSkills.includes(s.toLowerCase()));
          score = Math.round((matched.length / required.length) * 100);
        }

        return {
          ...job,
          matchScore: score,
          matchedSkills: matched
        };
      });

      // Filter by Portal
      if (portalFilter !== 'all') {
        jobs = jobs.filter(j => j.portal.toLowerCase() === portalFilter.toLowerCase());
      }

      // Filter by Match Level
      if (matchFilter === 'high') {
        jobs = jobs.filter(j => j.matchScore >= 75);
      } else if (matchFilter === 'med') {
        jobs = jobs.filter(j => j.matchScore >= 40);
      }

      // Sort by match score (highest first)
      jobs.sort((a, b) => b.matchScore - a.matchScore);

      // Recommendations (Top matches >= 50%)
      const recommended = jobs.filter(j => j.matchScore >= 50).slice(0, 3);

      if (recommended.length > 0 && matchFilter === 'all' && portalFilter === 'all' && !q) {
        recsSection.style.display = "block";
        recsContainer.innerHTML = recommended.map(job => renderJobCard(job, true)).join("");
      }

      if (jobs.length > 0) {
        container.innerHTML = jobs.map(job => renderJobCard(job, false)).join("");
      } else {
        container.innerHTML = `
          <div class="empty-state">
            <div class="empty-state__label">Zero Results</div>
            <div class="empty-state__hint">No active job listings match your current filters.</div>
          </div>
        `;
      }
    } else {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-state__label">Zero Results</div>
          <div class="empty-state__hint">No active job listings match your current keywords.</div>
        </div>
      `;
    }
  } catch (err) {
    console.error("Job search failed:", err);
    container.innerHTML = `
      <div class="empty-state">
        <div class="empty-state__label" style="color:#FF8A3D">Search Failed</div>
        <div class="empty-state__hint">The job sync proxy server appears to be offline. Verify your server connection.</div>
      </div>
    `;
  }
}

function renderJobCard(job, isRecommended) {
  const isHighMatch = job.matchScore >= 75;
  
  let matchClass = 'none';
  let badgeText = 'No profile skills match';

  if (!job.skillsRequired?.length) {
    badgeText = '';
  } else if (job.matchScore > 0) {
    matchClass = isHighMatch ? 'high' : 'low';
    badgeText = `${job.matchScore}% ATS Match`;
  }

  const required = job.skillsRequired || [];
  const listingUrl = /^https?:\/\//i.test(job.url || "") ? job.url : "";

  return `
    <div class="job-card">
      <div class="job-badge-row">
        <span class="job-company">${escapeHtml(job.company)}</span>
        ${badgeText ? `<span class="match-badge ${matchClass}">${badgeText}</span>` : ""}
      </div>
      <h3 class="job-title">${escapeHtml(job.title)}</h3>
      <div class="job-meta">
        <span>${escapeHtml(job.location)}</span>
        <span>${escapeHtml(job.postedAt)}</span>
      </div>
      <p class="job-desc">${escapeHtml(job.description)}</p>
      
      ${required.length > 0 ? `
        <div class="skills-preview">
          <div class="skills-preview-title">Required Core Skills</div>
          <div class="skills-list-span">
            ${required.map(s => {
              const matched = job.matchedSkills.some(m => m.toLowerCase() === s.toLowerCase());
              return `<span class="skill-item-tag ${matched ? 'match' : ''}">${escapeHtml(s)}</span>`;
            }).join("")}
          </div>
        </div>
      ` : ''}

      <div class="job-actions">
        <span class="job-salary">${escapeHtml(job.salary)}</span>
        ${listingUrl ? `<a href="${escapeHtml(listingUrl)}" target="_blank" rel="noopener noreferrer" class="btn-apply">Open listing</a>` : ""}
      </div>
    </div>
  `;
}

function escapeHtml(str) {
  if (!str) return "";
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#039;");
}

// Initial load
searchJobs();

document.addEventListener("DOMContentLoaded", function () {
  var f = document.getElementById("search-form");
  if (f) f.addEventListener("submit", function (e) { e.preventDefault(); searchJobs(); });
});
