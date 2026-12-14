(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory(
      require("./layout-normalizer"),
      require("./section-classifier"),
      require("./skill-taxonomy")
    );
  } else {
    root.JXA_ResumeParser = factory(
      root.JXA_LayoutNormalizer,
      root.JXA_SectionClassifier,
      root.JXA_SkillTaxonomy
    );
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function (Layout, Classifier, Taxonomy) {
  "use strict";

  const SENSITIVE_ID_RE = /\b(?:aadhaar|aadhar|pan\s*(?:card|no|number)|passport\s*(?:no|number)|bank\s*account|ifsc|ssn|social\s*security)\b/i;

  const DATE_RANGE_RE = /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2})\s*(?:[-–—]|to)\s*((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{1,2}\/\d{4}|\b(?:19|20)\d{2}|Present|Current|Ongoing|Pursuing)/i;
  const SINGLE_YEAR_RE = /\b((?:19|20)\d{2})\b/;

  const DEGREE_PATTERNS = [
    { level: "PhD", re: /\b(?:Ph\.?D\.?|Doctor\s+of\s+Philosophy|Doctorate)\b/i },
    { level: "Masters", re: /\b(?:M\.?Tech\.?|M\.?E\.?|M\.?S\.?|M\.?Sc\.?|MCA|MBA|M\.?Des\.?|M\.?Com\.?|M\.?Ed\.?|Master\s+of\s+(?:Technology|Engineering|Science|Computer\s+Applications|Business\s+Administration|Arts|Commerce|Design|Education))\b/i },
    { level: "Graduation", re: /\b(?:B\.?Tech\.?|B\.?E\.?|B\.?Sc\.?|B\.?Com\.?|B\.?A\.?|BCA|BBA|B\.?Des\.?|B\.?FA\.?|B\.?Ed\.?|Bachelor\s+of\s+(?:Technology|Engineering|Science|Commerce|Arts|Computer\s+Applications|Business\s+Administration|Design|Fine\s+Arts|Education)|Associate(?:'s)?\s+Degree)\b/i },
    { level: "Diploma", re: /\b(?:Diploma|Polytechnic|PG\s+Diploma)\b/i },
    { level: "Class 12", re: /\b(?:Intermediate|Higher\s+Secondary|Senior\s+Secondary|Class\s*XII|Class\s*12|12th|HSC|PUC|Pre-University)\b/i },
    { level: "Class 10", re: /\b(?:SSC|SSLC|Matriculation|Secondary\s+School|Class\s*X\b|Class\s*10|10th)\b/i }
  ];

  const ORG_INDICATOR_RE = /\b(?:Technologies|Solutions|Systems|Labs|Services|Consulting|Software|Industries|Enterprises|Corp|Corporation|Inc\.?|Ltd\.?|Pvt\.?\s*Ltd\.?|LLC|LLP|Group|Bank|University|Institute|College|School|Academy|Hospital|Clinic|Logistics|Motors|Manufacturing)\b/i;
  const TITLE_INDICATOR_RE = /\b(?:Developer|Engineer|Programmer|Architect|Analyst|Manager|Executive|Associate|Specialist|Consultant|Intern|Trainee|Lead|Director|Officer|Coordinator|Accountant|Auditor|Representative|Designer|Scientist|Researcher|Administrator|Supervisor|Technician|Operator|Advisor|Recruiter)\b/i;
  const EMP_TYPE_RE = /\b(Full[- ]?Time|Part[- ]?Time|Internship|Intern|Freelance|Contract|Temporary|Apprentice)\b/i;

  function addEvidence(evidence, field, value, sourceText, sourceSection, rule, confidence, ambiguous = false) {
    evidence.push({ field, value, sourceText: String(sourceText || "").slice(0, 300), sourceSection, rule, confidence, ambiguous });
  }

  function extractContactInfo(headerText, extraLinks = [], evidence = []) {
    const lines = String(headerText || "").split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const emailMatch = headerText.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    const email = emailMatch ? emailMatch[0] : "";
    if (email) addEvidence(evidence, "contact.email", email, email, "header", "email-regex", "high");

    const phoneMatch = headerText.match(/(?:\+(\d{1,3})[\s-]?)?(\(?\d{3,5}\)?(?:[\s.-]?\d{3,5}){1,2})/);
    let phoneCode = "", phone = "";
    if (phoneMatch) {
      const digits = phoneMatch[0].replace(/[^\d]/g, "");
      if (digits.length >= 7 && digits.length <= 15 && !/^(?:19|20)\d{2}/.test(digits)) {
        phoneCode = phoneMatch[1] ? `+${phoneMatch[1]}` : "";
        phone = phoneMatch[2].replace(/[^\d]/g, "");
        addEvidence(evidence, "contact.phone", `${phoneCode} ${phone}`.trim(), phoneMatch[0], "header", "phone-regex", "high");
      }
    }

    const allUrls = new Set(extraLinks);
    const urlMatches = headerText.match(/https?:\/\/[^\s|,;)>]+|(?:www\.)?[a-z0-9-]+\.[a-z]{2,}\/[^\s|,;)>]+/gi) || [];
    for (const u of urlMatches) {
      if (email && u.includes(email)) continue;
      allUrls.add(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    }

    let linkedin = "", github = "", portfolio = "";
    const otherLinks = [];
    for (const u of allUrls) {
      if (/linkedin\.com\/in\//i.test(u) && !linkedin) linkedin = u;
      else if (/github\.com\//i.test(u) && !github) github = u;
      else if (!portfolio && !/linkedin\.com|github\.com|example\.com\/(?:linkedin|github)/i.test(u)) portfolio = u;
      else otherLinks.push(u);
    }
    // Check bare linkedin.com/in/... or github.com/...
    if (!linkedin) {
      const li = headerText.match(/linkedin\.com\/in\/[A-Za-z0-9_-]+/i);
      if (li) linkedin = `https://${li[0]}`;
    }
    if (!github) {
      const gh = headerText.match(/github\.com\/[A-Za-z0-9_-]+/i);
      if (gh) github = `https://${gh[0]}`;
    }

    // Candidate name: first clean header line without email/phone/URL/title/org indicators
    let fullName = "";
    for (const sourceLine of lines.slice(0, 5)) {
      const inlineName = email && sourceLine.includes(email) ? sourceLine.slice(0, sourceLine.indexOf(email))
        .replace(/(?:[|•·]|\bemail\s*:)[ \t]*$/gi, "").trim() : "";
      const ln = inlineName && /^[\p{L}.’' -]{4,100}$/u.test(inlineName) ? inlineName : sourceLine;
      if (/@|https?:\/\/|linkedin\.com|github\.com|\d{5,}/i.test(ln)) continue;
      if (/^(?:resume|curriculum\s+vitae|cv|profile|summary|contact)$/i.test(ln)) continue;
      if (ORG_INDICATOR_RE.test(ln) || TITLE_INDICATOR_RE.test(ln)) continue;
      const words = ln.replace(/[|•·]/g, " ").trim().split(/\s+/);
      if (words.length >= 2 && words.length <= 4 && words.every(w => /^[\p{L}.'-]{1,25}$/u.test(w))) {
        fullName = words.join(" ");
        addEvidence(evidence, "contact.fullName", fullName, ln, "header", "header-name-line", "high");
        break;
      }
    }

    const firstName = headerText.match(/^\s*(?:first|given) name\s*:\s*([^\n]+)$/im)?.[1]?.trim() || "";
    const lastName = headerText.match(/^\s*(?:last|family) name\s*:\s*([^\n]+)$/im)?.[1]?.trim() || "";
    if (firstName) addEvidence(evidence, "contact.firstName", firstName, firstName, "header", "explicit-name-label", "high");
    if (lastName) addEvidence(evidence, "contact.lastName", lastName, lastName, "header", "explicit-name-label", "high");

    // Location: look for "City, State" or "City, Country" in header
    let location = "", city = "", state = "", country = "";
    for (const ln of lines.slice(0, 6)) {
      if (SENSITIVE_ID_RE.test(ln)) continue;
      const locMatch = ln.match(/\b([A-Z][a-zA-Z ]{2,24}),\s*([A-Z][a-zA-Z]{1,20})(?:,\s*([A-Z][a-zA-Z ]{2,20}))?\b/);
      if (locMatch && !/@/.test(locMatch[0]) && !ORG_INDICATOR_RE.test(locMatch[0])) {
        location = locMatch[0];
        city = locMatch[1].trim();
        if (locMatch[3]) { state = locMatch[2].trim(); country = locMatch[3].trim(); }
        else if (/^(?:IN|US|UK|CA|AU|India|USA|Germany|Singapore)$/i.test(locMatch[2])) { country = locMatch[2].trim(); }
        else { state = locMatch[2].trim(); }
        addEvidence(evidence, "contact.location", location, ln, "header", "header-location", "medium");
        break;
      }
    }

    return {
      fullName, firstName, lastName, email, phoneCode, phone,
      location, city, state, country, linkedin, github, portfolio, links: otherLinks
    };
  }

  function parseEducationSection(text, evidence = []) {
    if (!text) return [];
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const entries = [];
    let current = null;

    const flush = () => {
      if (current && (current.degree || current.institution || current.level)) {
        entries.push(current);
      }
      current = null;
    };

    for (const line of lines) {
      const cleanLine = line.replace(/^•\s*/, "").trim();
      const degHit = DEGREE_PATTERNS.find(d => d.re.test(cleanLine));
      const dr = cleanLine.match(DATE_RANGE_RE);
      const yr = !dr ? cleanLine.match(SINGLE_YEAR_RE) : null;
      const cgpaM = cleanLine.match(/(?:CGPA|GPA)\s*[:\-]?\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+(?:\.\d+)?))?/i);
      const pctM = cleanLine.match(/(\d{2}(?:\.\d+)?)\s*%/);

      if (degHit) {
        flush();
        const parts = cleanLine.replace(DATE_RANGE_RE, "").split(/\s*[|–—]\s*|,\s*(?=[A-Z])/);
        let degree = parts[0]?.trim() || cleanLine;
        let stream = "";
        const streamM = cleanLine.match(/(?:B\.?Tech\.?|B\.?E\.?|B\.?Sc\.?|M\.?Tech\.?|M\.?Sc\.?|Bachelor[^,\n]*|Master[^,\n]*)\s*(?:in|,|-|–)?\s*([A-Za-z &/]+?)(?=\s*(?:\||–|—|\d{4}|CGPA|GPA|%|$))/i);
        if (streamM && streamM[1] && streamM[1].trim().length >= 3) {
          stream = streamM[1].trim();
        }
        current = {
          level: degHit.level,
          degree,
          qualification: degree,
          stream,
          institution: "",
          university: "",
          startDate: dr ? dr[1].trim() : "",
          endDate: dr ? dr[2].trim() : (yr ? yr[1] : ""),
          graduationYear: dr ? (dr[2].match(/\d{4}/)?.[0] || "") : (yr ? yr[1] : ""),
          pursuing: dr ? /present|current|ongoing|pursuing/i.test(dr[2]) : false,
          cgpa: cgpaM ? cgpaM[1] : "",
          cgpaScale: cgpaM && cgpaM[2] ? cgpaM[2] : "",
          percentage: pctM ? pctM[1] : "",
          achievements: []
        };
        if (parts.length > 1 && ORG_INDICATOR_RE.test(parts[1])) {
          current.institution = parts[1].trim();
        }
        addEvidence(evidence, "education", degree, cleanLine, "Education", "degree-line", "high");
        continue;
      }

      if (!current) {
        current = {
          level: "", degree: "", qualification: "", stream: "", institution: "", university: "",
          startDate: dr ? dr[1].trim() : "", endDate: dr ? dr[2].trim() : (yr ? yr[1] : ""),
          graduationYear: dr ? (dr[2].match(/\d{4}/)?.[0] || "") : (yr ? yr[1] : ""),
          pursuing: false, cgpa: cgpaM ? cgpaM[1] : "", cgpaScale: cgpaM?.[2] || "",
          percentage: pctM ? pctM[1] : "", achievements: []
        };
      }

      if (dr && !current.startDate) { current.startDate = dr[1].trim(); current.endDate = dr[2].trim(); current.graduationYear = dr[2].match(/\d{4}/)?.[0] || ""; }
      else if (yr && !current.graduationYear) { current.endDate = yr[1]; current.graduationYear = yr[1]; }
      if (cgpaM && !current.cgpa) { current.cgpa = cgpaM[1]; current.cgpaScale = cgpaM[2] || ""; }
      if (pctM && !current.percentage) { current.percentage = pctM[1]; }

      const strippedMeta = cleanLine
        .replace(DATE_RANGE_RE, "")
        .replace(/(?:CGPA|GPA)\s*[:\-]?\s*\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)?/ig, "")
        .replace(/\d{2}(?:\.\d+)?\s*%/g, "")
        .replace(/[|•]/g, " ")
        .trim();

      if (current.degree && !current.stream && !current.institution &&
        /^(?:major\s*:\s*|in\s+)?(?:[A-Za-z &]{1,48} Engineering|Computer Science|Information Technology|Business Administration|ECE|CSE|EEE)$/i.test(strippedMeta)) {
        current.stream = strippedMeta.replace(/^(?:major\s*:\s*|in\s+)/i, "");
        addEvidence(evidence, "education.stream", current.stream, line, "Education", "discipline-line", "high");
      } else if (strippedMeta && !current.institution && (ORG_INDICATOR_RE.test(strippedMeta) || !/^•/.test(line))) {
        current.institution = strippedMeta;
      } else if (strippedMeta && /^•/.test(line)) {
        current.achievements.push(strippedMeta);
      }
    }
    flush();
    return entries;
  }

  function classifyRoleAndOrg(partA, partB) {
    const aIsTitle = TITLE_INDICATOR_RE.test(partA);
    const bIsTitle = TITLE_INDICATOR_RE.test(partB);
    const aIsOrg = ORG_INDICATOR_RE.test(partA);
    const bIsOrg = ORG_INDICATOR_RE.test(partB);

    if (aIsTitle && !bIsTitle) return { role: partA, organization: partB, ambiguous: false };
    if (bIsTitle && !aIsTitle) return { role: partB, organization: partA, ambiguous: false };
    if (bIsOrg && !aIsOrg) return { role: partA, organization: partB, ambiguous: false };
    if (aIsOrg && !bIsOrg) return { role: partB, organization: partA, ambiguous: false };
    return { role: partA, organization: partB, ambiguous: true };
  }

  function parseExperienceSection(text, evidence = []) {
    if (!text) return [];
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const entries = [];
    let current = null;

    const flush = () => {
      if (current && (current.role || current.organization || current.bullets.length)) {
        const joined = current.bullets.join("\n");
        current.technologies = Taxonomy.extractSkillsFromText(joined).map(s => s.canonical);
        entries.push(current);
      }
      current = null;
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const isBullet = /^•\s+|^[-*]\s+/.test(line);
      if (isBullet) {
        const bulletText = line.replace(/^(?:•|-|\*)\s+/, "").trim();
        if (!current) {
          current = { role: "", organization: "", employmentType: "", location: "", startDate: "", endDate: "", isCurrent: false, bullets: [], technologies: [] };
        }
        current.bullets.push(bulletText);
        continue;
      }

      const dr = line.match(DATE_RANGE_RE);
      const cleanHeader = line.replace(DATE_RANGE_RE, "").replace(/\s{2,}/g, " | ").trim();
      if (dr && current && !current.startDate && !current.endDate && !cleanHeader.replace(/[()|,\s]/g, "")) {
        current.startDate = dr[1].trim();
        current.endDate = dr[2].trim();
        current.isCurrent = /present|current|ongoing/i.test(dr[2]);
        addEvidence(evidence, "experience.dates", line, line, "Experience", "adjacent-date-range", "high");
        continue;
      }
      const empM = cleanHeader.match(EMP_TYPE_RE);
      const empType = empM ? empM[1] : "";

      // Check if line has "Role -- Company", "Company | Role", "Role at Company"
      const atSplit = cleanHeader.match(/^(.+?)\s+at\s+(.+)$/i);
      const sepSplit = cleanHeader.split(/\s*(?:--|–|—|\|)\s*/).map(s => s.trim()).filter(Boolean);

      if (dr || atSplit || sepSplit.length >= 2 || (TITLE_INDICATOR_RE.test(cleanHeader) && cleanHeader.length < 90)) {
        // Check if this is just a continuation organization/date line for an entry that just got its role on previous line
        if (current && !current.organization && !current.bullets.length && !atSplit && sepSplit.length === 1 && (ORG_INDICATOR_RE.test(cleanHeader) || dr)) {
          if (cleanHeader) current.organization = cleanHeader;
          if (dr) {
            current.startDate = dr[1].trim();
            current.endDate = dr[2].trim();
            current.isCurrent = /present|current|ongoing/i.test(dr[2]);
          }
          continue;
        }
        flush();
        let role = "", organization = "", ambiguous = false;
        if (atSplit) {
          role = atSplit[1].trim();
          organization = atSplit[2].trim();
        } else if (sepSplit.length >= 2) {
          const classified = classifyRoleAndOrg(sepSplit[0], sepSplit[1]);
          role = classified.role;
          organization = classified.organization;
          ambiguous = classified.ambiguous;
        } else {
          role = cleanHeader;
        }
        current = {
          role,
          organization,
          employmentType: empType || (/intern/i.test(role) ? "Internship" : ""),
          location: "",
          startDate: dr ? dr[1].trim() : "",
          endDate: dr ? dr[2].trim() : "",
          isCurrent: dr ? /present|current|ongoing/i.test(dr[2]) : false,
          bullets: [],
          technologies: [],
          ambiguous
        };
        addEvidence(evidence, "experience", `${role}${organization ? " @ " + organization : ""}`, line, "Experience", ambiguous ? "role-org-ambiguous" : "role-org-pattern", ambiguous ? "low" : "high", ambiguous);
        continue;
      }

      if (current && !current.organization && current.bullets.length === 0 && line.length < 80) {
        current.organization = line;
      } else if (current) {
        current.bullets.push(line);
      }
    }
    flush();
    return entries;
  }

  function parseProjectsSection(text, evidence = []) {
    if (!text) return [];
    const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const entries = [];
    let current = null;

    const flush = () => {
      if (current && current.name) {
        const body = [current.description, ...current.bullets].filter(Boolean).join("\n");
        current.technologies = Taxonomy.extractSkillsFromText(body).map(s => s.canonical);
        entries.push(current);
      }
      current = null;
    };

    for (const line of lines) {
      const isBullet = /^•\s+|^[-*]\s+/.test(line);
      if (isBullet) {
        const bText = line.replace(/^(?:•|-|\*)\s+/, "").trim();
        // Top-level project bullet if short and has "Title -- Subtitle" or no current project yet
        const isTitleBullet = !current || (/--|–|—|\|/.test(bText) && bText.length < 110 && !/[.]$/.test(bText));
        if (isTitleBullet && (!current || current.bullets.length > 0 || current.description)) {
          flush();
          const urlM = bText.match(/https?:\/\/\S+/);
          const cleanTitle = bText.replace(/https?:\/\/\S+/g, "").replace(/\b(?:Demo|Live|GitHub)\b\s*$/i, "").trim();
          const [name, subtitle] = cleanTitle.split(/\s*(?:--|–|—|\|)\s*/);
          current = {
            name: (name || cleanTitle).trim(),
            subtitle: (subtitle || "").trim(),
            description: "",
            bullets: [],
            technologies: [],
            url: urlM ? urlM[0] : "",
            githubUrl: urlM && /github\.com/i.test(urlM[0]) ? urlM[0] : ""
          };
          addEvidence(evidence, "projects", current.name, line, "Projects", "project-bullet-header", "high");
        } else {
          current.bullets.push(bText);
        }
        continue;
      }

      if (!current || (line.length < 95 && !/[.]$/.test(line) && current.bullets.length > 0)) {
        flush();
        const urlM = line.match(/https?:\/\/\S+/);
        const cleanTitle = line.replace(/https?:\/\/\S+/g, "").trim();
        const [name, subtitle] = cleanTitle.split(/\s*(?:--|–|—|\|)\s*/);
        current = {
          name: (name || cleanTitle).trim(),
          subtitle: (subtitle || "").trim(),
          description: "",
          bullets: [],
          technologies: [],
          url: urlM ? urlM[0] : "",
          githubUrl: urlM && /github\.com/i.test(urlM[0]) ? urlM[0] : ""
        };
        addEvidence(evidence, "projects", current.name, line, "Projects", "project-heading", "high");
      } else {
        current.description = current.description ? `${current.description} ${line}` : line;
      }
    }
    flush();
    return entries;
  }

  function parseCertificationsSection(text, evidence = []) {
    if (!text) return [];
    const lines = text.split(/\r?\n/).map(l => l.replace(/^(?:•|-|\*)\s+/, "").trim()).filter(line =>
      line && !SENSITIVE_ID_RE.test(line) && !/^(?:available|availability|notice period|open to relocation|willing to relocate|interests?|additional information)\b/i.test(line));
    return lines.map(line => {
      const urlM = line.match(/https?:\/\/\S+/);
      const yrM = line.match(DATE_RANGE_RE) || line.match(SINGLE_YEAR_RE);
      const clean = line.replace(/https?:\/\/\S+/g, "").replace(DATE_RANGE_RE, "").trim();
      const parts = clean.split(/\s*(?:--|–|—|\|)\s*|\s+(?:by|from)\s+/i).map(s => s.trim()).filter(Boolean);
      const cert = {
        name: parts[0] || clean,
        issuer: parts[1] || "",
        issueDate: yrM ? yrM[1] : "",
        expiryDate: "",
        credentialId: (line.match(/\b(?:ID|Credential(?:\s+ID)?)\s*[:#]?\s*([A-Za-z0-9-]{4,40})/i) || [])[1] || "",
        url: urlM ? urlM[0] : "",
        relatedTechnologies: Taxonomy.extractSkillsFromText(clean).map(s => s.canonical)
      };
      addEvidence(evidence, "certifications", cert.name, line, "Certifications", "certification-line", "high");
      return cert;
    });
  }

  function parseLanguagesSection(text, evidence = []) {
    if (!text) return [];
    const items = text.split(/[\n,;•]+/).map(s => s.replace(/^[-*]\s*/, "").trim()).filter(Boolean);
    const profRe = /\b(Native|Bilingual|Fluent|Professional(?:\s+working\s+proficiency)?|Intermediate|Basic|Elementary|A1|A2|B1|B2|C1|C2)\b/i;
    const out = [];
    for (const it of items) {
      const pm = it.match(profRe);
      const langName = it.replace(profRe, "").replace(/[():\-–—]/g, " ").replace(/\s+/g, " ").trim();
      if (!langName || langName.length > 40) continue;
      // Ensure programming languages are not misclassified as spoken languages
      if (/^(?:Java|Python|C\+\+|C#|SQL|JavaScript|TypeScript|Go|R|C|PHP|Ruby)$/i.test(langName)) continue;
      const entry = { language: langName, proficiency: pm ? pm[1] : "" };
      out.push(entry);
      addEvidence(evidence, "languages", entry.language, it, "Languages", "language-entry", "high");
    }
    return out;
  }

  /**
   * Parse normalized resume text into canonical structured resume model + evidence + coverage report.
   */
  function parseResume(rawText, options = {}) {
    const normalizedText = Layout.reconstructWrappedLines(rawText || "", line => Classifier.isSectionHeading(line, "resume"));
    const classification = Classifier.classifyDocumentType(normalizedText, options.destinationHint || "resume");
    const sections = Classifier.detectSections(normalizedText, "resume");
    const evidence = [];

    const bySection = new Map();
    const customSections = [];
    const unclassifiedBlocks = [];

    for (const sec of sections) {
      if (sec.canonical === "custom") {
        const items = sec.text.split(/\r?\n/).map(l => l.replace(/^(?:•|-|\*)\s+/, "").trim()).filter(Boolean);
        customSections.push({ title: sec.rawHeading, items, rawText: sec.text });
      } else {
        const prev = bySection.get(sec.canonical) || "";
        bySection.set(sec.canonical, prev ? `${prev}\n${sec.text}` : sec.text);
      }
    }

    const contact = extractContactInfo(bySection.get("header") || normalizedText.slice(0, 600), options.links || [], evidence);
    const summary = (bySection.get("summary") || "").trim();
    if (summary) addEvidence(evidence, "summary", summary, summary.slice(0, 200), "Summary", "section-summary", "high");

    const education = parseEducationSection(bySection.get("education") || "", evidence);
    const experience = parseExperienceSection(bySection.get("experience") || "", evidence);
    const projects = parseProjectsSection(bySection.get("projects") || "", evidence);
    const certifications = parseCertificationsSection(bySection.get("certifications") || "", evidence);
    const languages = parseLanguagesSection(bySection.get("languages") || "", evidence);

    const explicitSkills = Taxonomy.parseExplicitSkillList(bySection.get("skills") || "");
    const confirmedSkillSet = new Set([
      ...explicitSkills.recognized.map(s => s.canonical),
      ...explicitSkills.userDefined
    ]);

    // Also collect skills explicitly used in experience/projects (NOT from certification titles!)
    for (const exp of experience) {
      for (const t of exp.technologies || []) confirmedSkillSet.add(t);
    }
    for (const proj of projects) {
      for (const t of proj.technologies || []) confirmedSkillSet.add(t);
    }

    const achievements = (bySection.get("achievements") || "")
      .split(/\r?\n/).map(l => l.replace(/^(?:•|-|\*)\s+/, "").trim()).filter(Boolean);

    let noticePeriodDays = "";
    const additionalInformation = (bySection.get("additional") || "")
      .split(/\r?\n/).map(line => line.replace(/^(?:•|-|\*)\s+/, "").trim())
      .filter(line => {
        if (!line || SENSITIVE_ID_RE.test(line)) return false;
        const duration = line.match(/^notice\s+period\s*:?\s*(\d+)\s*days?\.?$/i);
        const immediate = /^(?:available\s+immediately|immediately\s+available|notice\s+period\s*:\s*immediate(?:ly)?)\.?$/i.test(line);
        if (!duration && !immediate) return true;
        const value = immediate ? "Immediately" : duration[1];
        if (noticePeriodDays && noticePeriodDays !== value) return true;
        noticePeriodDays = value;
        addEvidence(evidence, "noticePeriodDays", value, line, "Additional information", "explicit-availability", "high");
        return false;
      });
    for (const key of ["publications", "volunteering", "interests"]) {
      if (bySection.get(key)) {
        const items = bySection.get(key).split(/\r?\n/).map(l => l.replace(/^(?:•|-|\*)\s+/, "").trim()).filter(Boolean);
        customSections.push({ title: key.charAt(0).toUpperCase() + key.slice(1), items, rawText: bySection.get(key) });
      }
    }

    const totalLines = normalizedText.split(/\r?\n/).filter(l => l.trim().length > 0).length;
    const mappedSectionsCount = sections.filter(s => s.canonical !== "custom").length;

    return {
      schemaVersion: "2026-11-27-v1.0",
      classification,
      contact,
      summary,
      education,
      experience,
      projects,
      skills: Array.from(confirmedSkillSet),
      skillGroups: explicitSkills.grouped,
      userDefinedSkills: explicitSkills.userDefined,
      certifications,
      languages,
      achievements,
      noticePeriodDays,
      additionalInformation,
      customSections,
      unclassifiedBlocks,
      evidence,
      coverageReport: {
        totalNonEmptyLines: totalLines,
        detectedSections: sections.map(s => s.canonical),
        mappedSectionsCount,
        originalCharCount: String(rawText || "").length,
        normalizedCharCount: normalizedText.length
      },
      originalText: String(rawText || ""),
      normalizedText
    };
  }

  return {
    parseResume,
    extractContactInfo,
    parseEducationSection,
    parseExperienceSection,
    parseProjectsSection,
    parseCertificationsSection,
    parseLanguagesSection
  };
});
