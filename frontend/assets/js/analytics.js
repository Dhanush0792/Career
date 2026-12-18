/**
 * JobXApply Privacy-Respecting First-Party Analytics & Funnel Telemetry
 *
 * - Zero third-party trackers or ad-network beacons
 * - Zero PII (Personally Identifiable Information) collection
 * - Zero tracking cookies
 * - Respects Do Not Track (DNT) and Global Privacy Control (GPC)
 */

(function (window) {
  'use strict';

  var isConsentGranted = function () {
    try {
      if (
        window.doNotTrack === '1' ||
        navigator.doNotTrack === '1' ||
        navigator.doNotTrack === 'yes' ||
        navigator.globalPrivacyControl === true
      ) {
        return false;
      }
      // Explicit opt-in required: nonessential analytics stays off unless user opted in ('0')
      return localStorage.getItem('jxa_analytics_opt_out') === '0';
    } catch (e) {
      return false;
    }
  };

  function resolveApiBase() {
    if (window.CareerBridgeSync && window.CareerBridgeSync.SYNC_API) {
      return String(window.CareerBridgeSync.SYNC_API).replace(/\/+$/, '');
    }
    var h = window.location && window.location.hostname;
    if (h === 'localhost' || h === '127.0.0.1') {
      return 'http://localhost:8787/api';
    }
    return 'https://jobxapply-backend.onrender.com/api';
  }

  var ALLOWED_META_KEYS = {
    path: 1, referrerHost: 1, featureKey: 1, category: 1, label: 1,
    value: 1, plan: 1, tier: 1, source: 1, page: 1, campaignId: 1
  };

  function sanitizeMetadata(raw, depth) {
    if (!raw || typeof raw !== 'object' || (depth || 0) > 1) return {};
    var clean = {};
    var keys = Object.keys(raw).slice(0, 8);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!ALLOWED_META_KEYS[k]) continue;
      var v = raw[k];
      if (typeof v === 'string') {
        clean[k] = v.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[redacted]').slice(0, 120);
      } else if (typeof v === 'number' || typeof v === 'boolean') {
        clean[k] = v;
      }
    }
    return clean;
  }

  // Configured Google Tag Manager / GA4 container ID
  var GA4_MEASUREMENT_ID = "GTM-KTKTNHDM";

  function initGa4(measurementId, consentGranted) {
    if (!measurementId || !/^(?:G|GTM)-[A-Z0-9]{6,16}$/i.test(measurementId)) return;
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
      window.gtag = function () { window.dataLayer.push(arguments); };
    }
    if (!window.__jxaGa4Loaded) {
      window.__jxaGa4Loaded = true;
      window.gtag('consent', 'default', {
        analytics_storage: consentGranted ? 'granted' : 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied'
      });
      var isGtm = /^GTM-/i.test(measurementId);
      if (isGtm) {
        window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
      } else {
        window.gtag('js', new Date());
        window.gtag('config', measurementId, {
          anonymize_ip: true,
          send_page_view: false
        });
      }
      var s = document.createElement('script');
      s.async = true;
      s.src = isGtm
        ? 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(measurementId)
        : 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(measurementId);
      document.head.appendChild(s);
    } else if (consentGranted) {
      window.gtag('consent', 'update', {
        analytics_storage: 'granted'
      });
    }
  }

  var Analytics = {
    enabled: isConsentGranted(),
    ga4Id: GA4_MEASUREMENT_ID,
    sessionId: null,
    _sentKeys: {},

    init: function () {
      var dnt = (
        window.doNotTrack === '1' ||
        navigator.doNotTrack === '1' ||
        navigator.doNotTrack === 'yes' ||
        navigator.globalPrivacyControl === true
      );
      var optedOut = false;
      try { optedOut = localStorage.getItem('jxa_analytics_opt_out') === '1'; } catch (e) {}

      if (this.ga4Id && !dnt && !optedOut) {
        initGa4(this.ga4Id, this.enabled);
      }

      if (!this.enabled) {
        this.maybeShowConsentBanner();
        if (window.console && console.debug) {
          console.debug('[JobXApply Analytics] DNT/GPC or missing opt-in. Analytics deactivated.');
        }
        return;
      }

      this.sessionId = 's_' + Math.random().toString(36).substring(2, 11);
      this.trackPageView();

      if (window.addEventListener) {
        window.addEventListener('popstate', function () {
          Analytics.trackPageView();
        });
      }
    },

    maybeShowConsentBanner: function () {
      try {
        if (
          window.doNotTrack === '1' ||
          navigator.doNotTrack === '1' ||
          navigator.doNotTrack === 'yes' ||
          navigator.globalPrivacyControl === true
        ) {
          return;
        }
        var pref = localStorage.getItem('jxa_analytics_opt_out');
        if (pref === '0' || pref === '1') return;
        if (document.getElementById('jxa-analytics-consent-banner')) return;

        var banner = document.createElement('div');
        banner.id = 'jxa-analytics-consent-banner';
        banner.setAttribute('role', 'dialog');
        banner.setAttribute('aria-label', 'Analytics consent');
        banner.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:9999;max-width:360px;background:#0f172a;color:#e2e8f0;border:1px solid rgba(56,189,248,0.35);border-radius:12px;padding:14px 16px;box-shadow:0 12px 32px rgba(0,0,0,0.45);font-family:Inter,system-ui,sans-serif;font-size:13px;line-height:1.45;';

        var msg = document.createElement('p');
        msg.style.cssText = 'margin:0 0 10px 0;';
        msg.textContent = 'We use privacy-safe first-party and Google Analytics (GTM) only with your consent to measure page views and improve JobXApply.';
        banner.appendChild(msg);

        var row = document.createElement('div');
        row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;';

        var declineBtn = document.createElement('button');
        declineBtn.type = 'button';
        declineBtn.textContent = 'Decline';
        declineBtn.style.cssText = 'background:transparent;color:#94a3b8;border:1px solid rgba(148,163,184,0.35);border-radius:8px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:600;';
        declineBtn.addEventListener('click', function () {
          try { localStorage.setItem('jxa_analytics_opt_out', '1'); } catch (e) {}
          banner.remove();
        });

        var acceptBtn = document.createElement('button');
        acceptBtn.type = 'button';
        acceptBtn.textContent = 'Accept Analytics';
        acceptBtn.style.cssText = 'background:#0ea5e9;color:#082f49;border:none;border-radius:8px;padding:6px 12px;cursor:pointer;font-size:12px;font-weight:700;';
        acceptBtn.addEventListener('click', function () {
          try { localStorage.setItem('jxa_analytics_opt_out', '0'); } catch (e) {}
          banner.remove();
          Analytics.enabled = isConsentGranted();
          if (Analytics.enabled) Analytics.init();
        });

        row.appendChild(declineBtn);
        row.appendChild(acceptBtn);
        banner.appendChild(row);
        document.body.appendChild(banner);
      } catch (e) {}
    },

    trackPageView: function (customPath) {
      if (!this.enabled) return;
      var path = (customPath || window.location.pathname || '/').split('?')[0].slice(0, 120);
      var refHost = null;
      try {
        if (document.referrer) {
          refHost = new URL(document.referrer, window.location.origin).hostname;
        }
      } catch (e) {}

      var isLanding = path === '/' || path === '/index.html';
      this.sendBackendEvent(isLanding ? 'landing_page_view' : 'page_view', {
        path: path,
        referrerHost: refHost || 'direct'
      });

      if (this.ga4Id && Array.isArray(window.dataLayer)) {
        window.dataLayer.push({
          event: 'page_view',
          page_path: path,
          page_title: document.title || 'Untitled'
        });
      }

      this.dispatch('page_view', {
        path: path,
        title: document.title || 'Untitled',
        referrer: refHost,
        timestamp: new Date().toISOString()
      });
    },

    trackEvent: function (action, category, label, value) {
      if (!this.enabled) return;
      if (action && typeof action === 'string') {
        this.sendBackendEvent(action, {
          category: category || 'general',
          label: label || null,
          value: typeof value === 'number' ? value : null
        });
        if (this.ga4Id && Array.isArray(window.dataLayer)) {
          window.dataLayer.push({
            event: action,
            event_category: category || 'general',
            event_label: label || undefined,
            value: typeof value === 'number' ? value : undefined
          });
        }
      }
      this.dispatch('event', {
        action: action,
        category: category || 'general',
        label: label || null,
        value: typeof value === 'number' ? value : null,
        timestamp: new Date().toISOString()
      });
    },

    trackToolUse: function (toolName, detail) {
      if (!this.enabled) return;
      var map = {
        'ats-checker': 'ats_checker_used',
        'resume-builder': 'resume_builder_used',
        'cover-letter': 'cover_letter_tool_used'
      };
      if (map[toolName]) {
        this.sendBackendEvent(map[toolName], { featureKey: toolName });
      }
      this.dispatch('tool_interaction', {
        tool: toolName,
        detail: detail || null,
        timestamp: new Date().toISOString()
      });
    },

    sendBackendEvent: function (eventName, metadata) {
      if (!this.enabled || !eventName) return;
      var acquisition = window.getCapturedAcquisitionAttribution?.();
      var campaignId = acquisition && acquisition.utmCampaign;
      if (/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(campaignId || "")) {
        metadata = Object.assign({ campaignId: campaignId }, metadata);
      }
      var dedupeKey = eventName + ':' + (metadata && metadata.path ? metadata.path : '');
      var now = Date.now();
      if (this._sentKeys[dedupeKey] && now - this._sentKeys[dedupeKey] < 30000) {
        return;
      }
      this._sentKeys[dedupeKey] = now;

      var body = JSON.stringify({
        eventName: eventName,
        source: 'web',
        metadata: sanitizeMetadata(metadata)
      });
      var endpoint = resolveApiBase() + '/analytics/event';

      try {
        var token = window.localStorage ? window.localStorage.getItem('jxa_token') : null;
        if (!token && navigator.sendBeacon) {
          var blob = new Blob([body], { type: 'application/json' });
          navigator.sendBeacon(endpoint, blob);
          return;
        }
        var headers = { 'Content-Type': 'application/json' };
        if (token) headers['Authorization'] = 'Bearer ' + token;
        fetch(endpoint, {
          method: 'POST',
          headers: headers,
          body: body,
          keepalive: true
        }).catch(function () {});
      } catch (e) {}
    },

    dispatch: function (type, payload) {
      var eventData = {
        type: type,
        session: this.sessionId,
        data: payload
      };
      try {
        var customEvt = new CustomEvent('jobxapply:telemetry', { detail: eventData });
        window.dispatchEvent(customEvt);
      } catch (e) {}
    }
  };

  window.JobXApplyAnalytics = Analytics;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      Analytics.init();
    });
  } else {
    Analytics.init();
  }
})(window);
