renderAdminNav('payments.html');
verifyAdminAccess(loadPaymentsDashboard);

async function loadPaymentsDashboard() {
  const env = document.getElementById('env-filter').value;
  const q = env ? `?environment=${encodeURIComponent(env)}` : '';
  const pBody = document.getElementById('payments-tbody');
  const wBody = document.getElementById('webhooks-tbody');
  try {
    const endpoint = `/admin/payments${q}`;
    const renderPayments = (data) => {
      const s = data.summary || {};
      document.getElementById('kpi-live-rev').textContent = `₹${(Number(s.liveRevenuePaise || 0) / 100).toFixed(0)}`;
      document.getElementById('kpi-test-rev').textContent = `₹${(Number(s.testRevenuePaise || 0) / 100).toFixed(0)}`;
      document.getElementById('kpi-counts').textContent = `${s.liveCount || 0} / ${s.testCount || 0}`;
      document.getElementById('kpi-funnel').textContent = String((data.funnel && data.funnel.checkout_completed) || 0);

      AdminCharts.donut('chart-payments-donut', [
        { label: 'Live Payments', value: Number(s.liveCount || 0), color: '#15BE53' },
        { label: 'Test Payments', value: Number(s.testCount || 0), color: '#635BFF' }
      ], { centerValue: String((s.liveCount || 0) + (s.testCount || 0)), centerLabel: 'Orders' });

      pBody.innerHTML = (data.payments || []).map(p => `
        <tr>
          <td><span class="badge ${p.environment === 'live' ? 'badge-ok' : 'badge-ind'}">${escHtml(p.environment)}</span></td>
          <td style="font-family:var(--m);font-size:11.5px;">${escHtml(p.razorpayPaymentId)}</td>
          <td style="font-family:var(--m);font-size:11.5px;">${escHtml(p.razorpayOrderId)}</td>
          <td style="font-family:var(--m);font-size:11.5px;">${escHtml(p.userId)}</td>
          <td><strong>₹${(Number(p.amount || 0) / 100).toFixed(0)}</strong></td>
          <td><span class="badge badge-mut">${escHtml(p.paymentStatus)}</span></td>
          <td><span class="badge badge-ok">${escHtml(p.entitlementStatus)}</span></td>
        </tr>
      `).join('') || '<tr><td colspan="7" class="empty-state">No payments recorded yet.</td></tr>';

      wBody.innerHTML = (data.webhooks || []).map(w => `
        <tr>
          <td><span class="badge ${w.environment === 'live' ? 'badge-ok' : 'badge-ind'}">${escHtml(w.environment)}</span></td>
          <td>${escHtml(w.eventType)}</td>
          <td style="font-family:var(--m);font-size:11.5px;">${escHtml(w.eventId)}</td>
        <td><span class="badge badge-mut">${escHtml(w.processingStatus)}</span></td>
        <td>${escHtml(w.attempts)}</td>
      </tr>
    `).join('') || '<tr><td colspan="5" class="empty-state">No webhook events recorded yet.</td></tr>';
    };
    if (typeof adminSWR === 'function') {
      await adminSWR(endpoint, renderPayments);
    } else {
      const res = await adminFetch(endpoint);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || `Request failed (${res.status})`;
        pBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--rose);">${escHtml(msg)}</td></tr>`;
        wBody.innerHTML = `<tr><td colspan="5" class="empty-state" style="color:var(--rose);">${escHtml(msg)}</td></tr>`;
        return;
      }
      renderPayments(data);
    }
  } catch (err) {
    const msg = err?.message || 'Unable to reach backend server.';
    pBody.innerHTML = `<tr><td colspan="7" class="empty-state" style="color:var(--rose);">${escHtml(msg)}</td></tr>`;
  }
}

document.getElementById('refresh-btn').addEventListener('click', loadPaymentsDashboard);
document.getElementById('env-filter').addEventListener('change', loadPaymentsDashboard);
document.getElementById('grant-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const res = await adminFetch('/admin/grants', {
    method: 'POST',
    body: JSON.stringify({
      userId: document.getElementById('g-user').value.trim(),
      action: document.getElementById('g-action').value,
      days: Number(document.getElementById('g-days').value || 30),
      environment: document.getElementById('g-env').value,
      reason: document.getElementById('g-reason').value.trim()
    })
  });
  const out = await res.json().catch(() => ({}));
  const msgEl = document.getElementById('grant-msg');
  msgEl.style.color = res.ok ? '#059669' : '#DC2626';
  msgEl.textContent = res.ok ? `Audit recorded: ${out.audit?.id}` : (out.error || `Failed (${res.status})`);
  if (res.ok) loadPaymentsDashboard();
});
