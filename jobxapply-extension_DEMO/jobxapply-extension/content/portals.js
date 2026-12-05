// Per-portal adapters, keyed by hostname suffix.
// classify(el, helpers) returns { key, status, method } to override the generic rules,
// or undefined to fall through to them. key null + status 'review' means "ask the user".
//
// IMPORTANT: the ids below follow the conventions these portals are known for. Portals change their
// markup, so check each one on a real application page and adjust the tables.
(function () {
  window.JXPortals = window.JXPortals || {};
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const review = { key: null, status: 'review', method: 'portal map', note: 'needs your answer' };
  const table = (read, map) => (el) => {
    const v = read(el);
    if (!v || !has(map, v)) return undefined;
    return map[v] === null ? review : { key: map[v], status: 'match', method: 'portal map' };
  };

  // Greenhouse: classic and job-boards pages
  window.JXPortals['greenhouse.io'] = {
    classify: table((el) => el.id, {
      first_name: 'first', last_name: 'last', email: 'email', phone: 'phone', resume: 'resume',
      job_application_first_name: 'first', job_application_last_name: 'last',
      job_application_email: 'email', job_application_phone: 'phone',
      'candidate-location': 'location', job_application_location: 'location',
      cover_letter: null,
    }),
  };

  // Workday: fields carry data-automation-id. Custom dropdowns (country, state, phone type) are not native selects
  // and are not handled yet.
  const workday = {
    classify: table((el) => el.getAttribute('data-automation-id'), {
      'legalNameSection_firstName': 'first', 'legalNameSection_lastName': 'last',
      'email': 'email', 'phone-number': 'phone', 'addressSection_city': 'location',
      'file-upload-input-ref': 'resume', 'linkedinQuestion': 'linkedin',
    }),
  };
  window.JXPortals['myworkdayjobs.com'] = workday;
  window.JXPortals['myworkdaysite.com'] = workday;
})();
