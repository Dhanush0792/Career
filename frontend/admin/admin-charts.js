// admin-charts.js — Lightweight Interactive SVG Charts for JobXApply Admin Console
window.AdminCharts = (function () {
  const PALETTE = ['#635BFF', '#15BE53', '#FF8A3D', '#0284C7', '#EC4899', '#8B5CF6', '#F59E0B'];

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Interactive SVG Donut / Pie Chart
  function donut(container, items, opts = {}) {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;
    const data = (items || []).filter(d => Number(d.value) > 0);
    const total = data.reduce((s, d) => s + Number(d.value), 0);
    if (!total) {
      el.innerHTML = `<div class="empty-state">${esc(opts.emptyText || 'No data available yet')}</div>`;
      return;
    }
    const size = opts.size || 180;
    const cx = size / 2;
    const cy = size / 2;
    const r = size * 0.36;
    const strokeW = opts.strokeWidth || 24;
    const circ = 2 * Math.PI * r;

    let offset = 0;
    const slices = data.map((d, idx) => {
      const val = Number(d.value);
      const frac = val / total;
      const dash = frac * circ;
      const color = d.color || PALETTE[idx % PALETTE.length];
      const seg = `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${color}" stroke-width="${strokeW}"
        stroke-dasharray="${dash.toFixed(2)} ${(circ - dash).toFixed(2)}"
        stroke-dashoffset="${(-offset).toFixed(2)}"
        transform="rotate(-90 ${cx} ${cy})"
        style="transition:opacity .15s;cursor:pointer;">
        <title>${esc(d.label)}: ${val.toLocaleString()} (${Math.round(frac * 100)}%)</title>
      </circle>`;
      offset += dash;
      return { seg, color, label: d.label, val, pct: Math.round(frac * 100) };
    });

    const centerVal = opts.centerValue !== undefined ? opts.centerValue : total.toLocaleString();
    const centerLbl = opts.centerLabel || 'Total';

    el.innerHTML = `
      <div style="display:flex;align-items:center;gap:24px;flex-wrap:wrap;justify-content:center;">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" style="flex:none;overflow:visible;">
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#EEF2F7" stroke-width="${strokeW}"/>
          ${slices.map(s => s.seg).join('')}
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" style="font-family:var(--f);font-size:22px;font-weight:600;fill:#0A2540;">${esc(centerVal)}</text>
          <text x="${cx}" y="${cy + 15}" text-anchor="middle" style="font-family:var(--m);font-size:10.5px;fill:#64748B;text-transform:uppercase;">${esc(centerLbl)}</text>
        </svg>
        <div style="display:flex;flex-direction:column;gap:8px;min-width:160px;flex:1;">
          ${slices.map(s => `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:13px;">
              <span style="display:flex;align-items:center;gap:8px;color:#33465C;">
                <span class="chart-dot" style="background:${s.color};"></span>
                ${esc(s.label)}
              </span>
              <span style="font-family:var(--m);font-size:12px;font-weight:600;color:#0A2540;">${s.val.toLocaleString()} <span style="color:#64748B;font-weight:400;">(${s.pct}%)</span></span>
            </div>
          `).join('')}
        </div>
      </div>
    `;
  }

  // Smooth SVG Area + Line Trend Graph
  function areaTrend(container, series, opts = {}) {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;
    const pts = series || [];
    if (!pts.length) {
      el.innerHTML = `<div class="empty-state">${esc(opts.emptyText || 'No trend data recorded yet')}</div>`;
      return;
    }
    const w = 560, h = 210, padL = 38, padR = 16, padT = 18, padB = 30;
    const plotW = w - padL - padR;
    const plotH = h - padT - padB;
    const maxV = Math.max(1, ...pts.map(p => Number(p.value) || 0));
    const color = opts.color || '#635BFF';
    const uid = 'grad_' + Math.random().toString(36).slice(2, 8);

    const coords = pts.map((p, i) => {
      const x = padL + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW);
      const y = padT + plotH - ((Number(p.value) || 0) / maxV) * plotH;
      return { x, y, label: p.label, value: Number(p.value) || 0 };
    });

    const lineD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
    const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(1)} ${(padT + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padT + plotH).toFixed(1)} Z`;

    const gridLines = [0, 0.5, 1].map(t => {
      const gy = padT + plotH - t * plotH;
      const gv = Math.round(maxV * t);
      return `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="#E3E8EE" stroke-dasharray="3 3"/>
        <text x="${padL - 8}" y="${(gy + 4).toFixed(1)}" text-anchor="end" style="font-family:var(--m);font-size:10px;fill:#64748B;">${gv}</text>`;
    }).join('');

    const stepLabel = Math.max(1, Math.ceil(coords.length / 7));
    const xLabels = coords.filter((_, i) => i % stepLabel === 0 || i === coords.length - 1)
      .map(c => `<text x="${c.x.toFixed(1)}" y="${h - 8}" text-anchor="middle" style="font-family:var(--m);font-size:10px;fill:#64748B;">${esc(c.label)}</text>`).join('');

    const dots = coords.map(c => `<circle cx="${c.x.toFixed(1)}" cy="${c.y.toFixed(1)}" r="4" fill="#fff" stroke="${color}" stroke-width="2.2"><title>${esc(c.label)}: ${c.value.toLocaleString()}</title></circle>`).join('');

    el.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;">
        <defs>
          <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${color}" stop-opacity="0.26"/>
            <stop offset="100%" stop-color="${color}" stop-opacity="0.01"/>
          </linearGradient>
        </defs>
        ${gridLines}
        <path d="${areaD}" fill="url(#${uid})"/>
        <path d="${lineD}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
        ${dots}
        ${xLabels}
      </svg>
    `;
  }

  // Horizontal Bar / Funnel Chart
  function barChart(container, items, opts = {}) {
    const el = typeof container === 'string' ? document.getElementById(container) : container;
    if (!el) return;
    const data = items || [];
    if (!data.length) {
      el.innerHTML = `<div class="empty-state">${esc(opts.emptyText || 'No metrics recorded yet')}</div>`;
      return;
    }
    const maxV = Math.max(1, ...data.map(d => Number(d.value) || 0));
    el.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px;">
      ${data.map((d, i) => {
        const val = Number(d.value) || 0;
        const pct = Math.max(2, Math.round((val / maxV) * 100));
        const color = d.color || PALETTE[i % PALETTE.length];
        return `
          <div>
            <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:5px;">
              <span style="color:#0A2540;font-weight:500;">${esc(d.label)}</span>
              <span style="font-family:var(--m);font-size:12px;color:#33465C;">${val.toLocaleString()}${d.suffix ? ' ' + esc(d.suffix) : ''}</span>
            </div>
            <div style="height:9px;background:#EEF2F7;border-radius:999px;overflow:hidden;">
              <div style="width:${pct}%;height:100%;background:${color};border-radius:999px;transition:width .35s ease;"></div>
            </div>
          </div>
        `;
      }).join('')}
    </div>`;
  }

  return { donut, areaTrend, barChart, PALETTE };
})();
