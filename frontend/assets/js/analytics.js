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

  var Analytics = {
    enabled: isConsentGranted(),
    sessionId: null,
    _sentKeys: {},

    init: function () {
      if (!this.enabled) {
        if (window.console && console.debug) {
          console.debug('[JobXApply Analytics] DNT/GPC detected. Analytics deactivated.');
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
