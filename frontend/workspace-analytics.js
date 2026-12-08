/**
 * JobXApply Shared Analytics & Canonical Profile Readiness Engine
 * Used by dashboard.html, tracker.html, and profile-setup.html
 */
(function (global) {
  'use strict';

  const DAY_MS = 86400000;

  const STAGE_DEFS = [
    { key: 'saved',     label: 'Saved',     color: '#9AA7B8' },
    { key: 'applied',   label: 'Applied',   color: '#635BFF' },
    { key: 'interview', label: 'Interview', color: '#FF8A3D' },
    { key: 'offer',     label: 'Offer',     color: '#15BE53' },
    { key: 'rejected',  label: 'Rejected',  color: '#F2467C' }
  ];

  const RAW_TO_GROUP = {
    saved: 'saved',
    prepared: 'saved',
    autofilled: 'saved',
    applied: 'applied',
    screening: 'applied',
    interview: 'interview',
    offer: 'offer',
    rejected: 'rejected',
    withdrawn: 'rejected'
  };

  function normalizeStatus(raw) {
    const s = String(raw || 'applied').trim().toLowerCase();
    return RAW_TO_GROUP[s] ? s : 'applied';
  }

  function groupIndexForStatus(raw) {
    const norm = normalizeStatus(raw);
    const grp = RAW_TO_GROUP[norm] || 'applied';
    return Math.max(0, STAGE_DEFS.findIndex(d => d.key === grp));
  }

  function parseTimestamp(val, fallback) {
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) return val;
    if (typeof val === 'string' && val.trim()) {
      const t = Date.parse(val);
      if (Number.isFinite(t)) return t;
    }
    return fallback;
  }

  function isSubmittedStatus(raw) {
    const s = normalizeStatus(raw);
    return s === 'applied' || s === 'screening' || s === 'interview' || s === 'offer' || s === 'rejected';
  }

  function isActiveStatus(raw) {
    const s = normalizeStatus(raw);
    return s === 'applied' || s === 'screening' || s === 'interview';
  }

  function daysBetween(nowMs, thenMs) {
    if (!thenMs || !Number.isFinite(thenMs)) return 0;
    return Math.max(0, Math.floor((nowMs - thenMs) / DAY_MS));
  }

  function computeTrackerAnalytics(appsInput, nowMs = Date.now()) {
    const list = Array.isArray(appsInput) ? appsInput : [];
    const seen = new Set();
    const deduped = [];
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const key = raw.id ? String(raw.id) : `${raw.company || ''}::${raw.role || ''}::${raw.date || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const status = normalizeStatus(raw.status);
      const groupIdx = groupIndexForStatus(status);
      const appliedAt = parseTimestamp(raw.ap || raw.createdAt || raw.date, null);
      const updatedAt = parseTimestamp(raw.up || raw.updatedAt || raw.date || raw.createdAt, appliedAt);
      const stalled = isActiveStatus(status) && updatedAt !== null && daysBetween(nowMs, updatedAt) >= 14;

      deduped.push({
        raw,
        id: raw.id || key,
        title: String(raw.role || raw.title || raw.t || 'Untitled Role').trim(),
        company: String(raw.company || raw.co || 'Unknown Company').trim(),
        portal: String(raw.portal || raw.p || 'Direct').trim() || 'Direct',
        status,
        groupIdx,
        appliedAt,
        updatedAt,
        stalled,
        daysSinceUpdate: updatedAt !== null ? daysBetween(nowMs, updatedAt) : null
      });
    }

    const counts = [0, 0, 0, 0, 0];
    let submitted = 0;
    let active = 0;
    let interviews = 0;
    let offers = 0;
    let stalledCount = 0;

    const weekly12 = Array(12).fill(0);
    const heatmap112 = Array(112).fill(0);
    const portalMap = {};

    for (const item of deduped) {
      counts[item.groupIdx]++;
      if (isSubmittedStatus(item.status)) {
        submitted++;
        if (!portalMap[item.portal]) portalMap[item.portal] = { sent: 0, responses: 0 };
        portalMap[item.portal].sent++;
        if (item.groupIdx === 2 || item.groupIdx === 3) {
          portalMap[item.portal].responses++;
        }
      }
      if (isActiveStatus(item.status)) active++;
      if (item.groupIdx === 2) interviews++;
      if (item.groupIdx === 3) offers++;
      if (item.stalled) stalledCount++;

      if (item.appliedAt !== null && isSubmittedStatus(item.status)) {
        const w = Math.floor((nowMs - item.appliedAt) / (7 * DAY_MS));
        if (w >= 0 && w < 12) weekly12[11 - w]++;
      }

      const seenDays = new Set();
      [item.appliedAt, item.updatedAt].forEach(ts => {
        if (ts === null) return;
        const d = Math.floor((nowMs - ts) / DAY_MS);
        if (d >= 0 && d < 112 && !seenDays.has(d)) {
          seenDays.add(d);
          heatmap112[111 - d]++;
        }
      });
    }

    const responseCount = interviews + offers;
    const responseRate = submitted > 0 ? Math.round((responseCount / submitted) * 100) : 0;

    const needsAttention = deduped
      .filter(i => isActiveStatus(i.status) && i.stalled)
      .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0))
      .slice(0, 6);

    const portalMetrics = Object.entries(portalMap)
      .map(([portal, m]) => ({
        portal,
        sent: m.sent,
        responses: m.responses,
        rate: m.sent > 0 ? Math.round((m.responses / m.sent) * 100) : 0
      }))
      .sort((a, b) => b.sent - a.sent);

    return {
      total: deduped.length,
      items: deduped,
      counts,
      submitted,
      active,
      interviews,
      offers,
      stalled: stalledCount,
      responseRate,
      weekly12,
      weekly4: weekly12.slice(8),
      heatmap112,
      portalMetrics,
      needsAttention
    };
  }

  function hasText(v) {
    return v !== null && v !== undefined && String(v).trim().length > 0;
  }

  function computeProfileReadiness(profile) {
    if (!profile || typeof profile !== 'object') {
      return {
        status: 'empty',
        score: 0,
        doneCount: 0,
        totalCount: 6,
        items: [],
        missingItems: []
      };
    }

    const fullName = profile.fullName || profile.name || (profile.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : '');
    const email = profile.email || (typeof localStorage !== 'undefined' ? localStorage.getItem('jxa_user_email') : '') || '';
    const phone = profile.phone || '';
    const city = profile.city || '';

    const hasPersonal = hasText(fullName) && hasText(email) && hasText(phone) && hasText(city);
    const personalTarget = !hasText(fullName) ? 'f-fullName' : !hasText(email) ? 'f-email' : !hasText(phone) ? 'f-phone' : 'f-city';

    const hasEducation = Boolean(
      hasText(profile.education) ||
      hasText(profile.eduGrad_degree) ||
      hasText(profile.eduGrad_college) ||
      hasText(profile.edu12_board) ||
      hasText(profile.edu10_board)
    );

    const skillsArr = Array.isArray(profile.skills)
      ? profile.skills.filter(s => hasText(s))
      : String(profile.skills || '').split(',').map(s => s.trim()).filter(Boolean);
    const hasSkills = skillsArr.length >= 3;

    const isFresher = String(profile.careerLevel || '').toLowerCase().includes('fresher') ||
      String(profile.careerLevel || '').toLowerCase().includes('student') ||
      Number(profile.totalExperience || 0) === 0;
    const hasExperienceOrProjects = Boolean(
      hasText(profile.experience) ||
      (Array.isArray(profile.experienceList) && profile.experienceList.length > 0) ||
      (Array.isArray(profile.projects) && profile.projects.length > 0) ||
      (isFresher && hasText(profile.projectsSummary))
    );

    const hasMasterResume = hasText(profile.uploadedDocs?.masterResume_doc?.name);
    const hasResume = hasMasterResume || hasText(profile.resumeFileName) || hasText(profile.resumeDraft) || hasText(profile.resumeText);

    const hasPrefs = Boolean(
      hasText(profile.targetRole) ||
      hasText(profile.targetRoles) ||
      hasText(profile.preferredLocations) ||
      hasText(profile.workAuthorization)
    );
    const prefsTarget = !hasText(profile.workAuthorization) ? 'f-workAuthStatus' : 'f-preferredLocations';

    const items = [
      {
        id: 'personal_identity',
        label: 'Basic information',
        missingText: !hasText(phone) ? 'Add your phone number in Personal Details' : !hasText(city) ? 'Add your current city in Personal Details' : 'Complete your Personal Details',
        done: hasPersonal,
        weight: 20,
        route: 'profile-setup.html',
        section: 'personal',
        field: personalTarget
      },
      {
        id: 'education',
        label: 'Education',
        missingText: 'Complete your education details',
        done: hasEducation,
        weight: 20,
        route: 'profile-setup.html',
        section: 'education',
        field: 'f-eduGrad_college'
      },
      {
        id: 'skills',
        label: 'Skills',
        missingText: 'Add at least 3 technical or role skills',
        done: hasSkills,
        weight: 20,
        route: 'profile-setup.html',
        section: 'skills',
        field: 'new-skill-input'
      },
      {
        id: 'experience',
        label: isFresher ? 'Projects or experience' : 'Work experience',
        missingText: isFresher ? 'Add a project or internship record' : 'Add your work experience details',
        done: hasExperienceOrProjects,
        weight: 15,
        route: 'profile-setup.html',
        section: 'employment',
        field: 'f-totalExperience'
      },
      {
        id: 'documents',
        label: hasResume && !hasMasterResume && !hasText(profile.resumeFileName) ? 'Resume content saved' : 'Master resume uploaded',
        missingText: 'Upload your master resume (PDF or DOCX)',
        done: hasResume,
        weight: 15,
        route: 'profile-setup.html',
        section: 'credentials',
        field: 'master-resume-upload-btn'
      },
      {
        id: 'preferences',
        label: 'Preferences & screening answers',
        missingText: 'Complete your target role and screening preferences',
        done: hasPrefs,
        weight: 10,
        route: 'profile-setup.html',
        section: 'authorization',
        field: prefsTarget
      }
    ];

    const score = items.reduce((sum, it) => sum + (it.done ? it.weight : 0), 0);
    const doneCount = items.filter(it => it.done).length;
    const missingItems = items.filter(it => !it.done).map(it => ({
      ...it,
      href: `${it.route}?section=${encodeURIComponent(it.section)}&field=${encodeURIComponent(it.field)}`
    }));

    return {
      status: score === 100 ? 'complete' : 'incomplete',
      score,
      doneCount,
      totalCount: items.length,
      items,
      missingItems
    };
  }

  global.JXA_ANALYTICS = {
    STAGE_DEFS,
    normalizeStatus,
    groupIndexForStatus,
    isSubmittedStatus,
    isActiveStatus,
    computeTrackerAnalytics,
    computeProfileReadiness
  };
})(window);
