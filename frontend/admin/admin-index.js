renderAdminNav('index.html');
document.getElementById('btn-refresh-overview').addEventListener('click', () => verifyAdminAccess(loadDashboardData));

let overviewRequest;
function loadDashboardData(initialStats) {
  if (overviewRequest) return overviewRequest;
  overviewRequest = Promise.allSettled([
    loadServerStatus(), loadStats(initialStats), loadEnvironment(), loadToolUsage(),
    loadGrowth(), loadBanner(), loadActivityLog()
  ]).finally(() => { overviewRequest = null; });
  return overviewRequest;
}

async function loadServerStatus() {
  const hBadge = document.getElementById('server-badge');
  try {
    const hRes = await fetch(`${ADMIN_API}/status`, { signal: AbortSignal.timeout(12000) });
    if (hRes.ok) {
      hBadge.textContent = 'ONLINE';
      hBadge.className = 'badge badge-ok';
    } else {
      hBadge.textContent = 'DEGRADED';
      hBadge.className = 'badge badge-or';
    }
  } catch (_) {
    hBadge.textContent = 'OFFLINE';
    hBadge.className = 'badge badge-rose';
  }

}

async function loadStats(initialStats) {
  try {
    const renderStats = (data) => {
      const s = data.stats || {};
      document.getElementById('stat-total-users').textContent = fmtNum(s.totalUsers);
      document.getElementById('stat-tier-ratio').textContent = `${fmtNum(s.freeUsers)} Free / ${fmtNum(s.paidUsers)} Pro`;
      document.getElementById('stat-page-views').textContent = fmtNum(s.pageViews);
      document.getElementById('stat-api-requests').textContent = fmtNum(s.apiRequests);
      document.getElementById('stat-profiles').textContent = fmtNum(s.totalProfiles);
      document.getElementById('stat-apps').textContent = fmtNum(s.totalApplications);
      document.getElementById('stat-pending-reports').textContent = fmtNum(s.pendingReports);

      AdminCharts.donut('chart-tier-donut', [
        { label: 'Free Tier', value: Number(s.freeUsers || 0), color: '#635BFF' },
        { label: 'Pro Pass', value: Number(s.paidUsers || 0), color: '#15BE53' }
      ], { centerValue: fmtNum(s.totalUsers), centerLabel: 'Users' });
    };
    if (initialStats) {
      const data = await initialStats.json();
      renderStats(data);
      adminCacheSet('/admin/stats', data);
    } else if (typeof adminSWR === 'function') {
      await adminSWR('/admin/stats', renderStats, { signal: AbortSignal.timeout(12000) });
    } else {
      const sRes = await adminFetch('/admin/stats');
      if (sRes.ok) renderStats(await sRes.json());
    }
  } catch (e) {
    document.querySelectorAll('.kpi-val:empty').forEach(el => { el.textContent = 'Unavailable'; });
    showToast('Failed to load stats: ' + e.message, 'error');
  }

}

function loadEnvironment() {
  return overviewFetch('/admin/overview').then(r => r.ok ? r.json() : null).then(ov => {
    if (ov?.environment) {
      const el = document.getElementById('env-badge');
      el.textContent = 'ENV: ' + ov.environment.toUpperCase();
      el.className = ov.environment === 'live' ? 'badge badge-ok' : 'badge badge-ind';
    }
  }).catch(() => {});

}

function overviewFetch(path) {
  return adminFetch(path, { signal: AbortSignal.timeout(12000) });
}

async function loadToolUsage() {
  try {
    const tRes = await overviewFetch('/admin/tool-usage');
    if (tRes.ok) {
      const tData = await tRes.json();
      const t = tData.tools || {};
      AdminCharts.barChart('chart-tool-bars', [
        { label: `Autofill Engine (Today: ${t.autofill?.today || 0})`, value: t.autofill?.total || 0, color: '#635BFF' },
        { label: `Resume Studio (Today: ${t.resumeBuilder?.today || 0})`, value: t.resumeBuilder?.total || 0, color: '#15BE53' },
        { label: `ATS Checker (Today: ${t.atsChecker?.today || 0})`, value: t.atsChecker?.total || 0, color: '#0284C7' },
        { label: `Cover Letters (Today: ${t.coverLetter?.today || 0})`, value: t.coverLetter?.total || 0, color: '#FF8A3D' },
        { label: `Profile Sync (Today: ${t.profileSync?.today || 0})`, value: t.profileSync?.total || 0, color: '#8B5CF6' },
        { label: `Tracker Sync (Today: ${t.trackerSync?.today || 0})`, value: t.trackerSync?.total || 0, color: '#EC4899' }
      ]);
    }
  } catch (_) {}

}

async function loadGrowth() {
  try {
    const gRes = await overviewFetch('/admin/acquisition?range=30d');
    if (gRes.ok) {
      const g = await gRes.json();
      const days = (g.trends && g.trends.daily) || g.dailySignups || g.series || [];
      const pts = Array.isArray(days)
        ? days.slice(-14).map(d => ({ label: (d.period || d.date || d.day || '').slice(5), value: d.count || d.signups || d.value || 0 }))
        : Object.entries(days).slice(-14).map(([k, v]) => ({ label: k.slice(5), value: Number(v) || 0 }));
      AdminCharts.areaTrend('chart-growth-trend', pts, { emptyText: 'No daily signup records yet' });
    } else {
      AdminCharts.areaTrend('chart-growth-trend', [], { emptyText: 'Growth trend unavailable' });
    }
  } catch (_) {
    AdminCharts.areaTrend('chart-growth-trend', [], { emptyText: 'Growth trend unavailable' });
  }

}

async function loadBanner() {
  try {
    const bRes = await overviewFetch('/admin/banner');
    if (bRes.ok) {
      const bData = await bRes.json();
      const bEl = document.getElementById('banner-status-val');
      if (bData.banner && bData.banner.active) {
        bEl.textContent = 'Banner: Active (' + bData.banner.severity + ')';
        bEl.style.color = '#059669';
      } else {
        bEl.textContent = 'Banner: Disabled';
      }
    }
  } catch (_) {}

}


async function loadActivityLog() {
  try {
    const aRes = await overviewFetch('/admin/activity-log');
    if (aRes.ok) {
      const aData = await aRes.json();
      const logs = aData.logs || [];
      const container = document.getElementById('activity-feed-list');
      if (!logs.length) {
        container.innerHTML = '<div class="empty-state">No activity logged yet.</div>';
        return;
      }
      container.innerHTML = logs.slice(0, 10).map(l => {
        const isErr = ['warning', 'error'].includes((l.status || '').toLowerCase());
        return `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border-radius:12px;background:${isErr ? '#FEF2F2' : '#F8FAFC'};border:1px solid ${isErr ? '#FECACA' : '#E3E8EE'};">
          <span style="font-size:13px;color:#0A2540;">${escHtml(l.msg)}</span>
          <span style="font-family:var(--m);font-size:11px;color:#64748B;white-space:nowrap;">${escHtml(l.time)}</span>
        </div>`;
      }).join('');
    }
  } catch (_) {}
}

verifyAdminAccess(initialStats => {
  loadDashboardData(initialStats);
  setInterval(() => {
    if (!document.hidden) loadActivityLog();
  }, 15000);
});
