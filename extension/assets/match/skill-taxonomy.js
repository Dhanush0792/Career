(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JXA_SkillTaxonomy = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const TAXONOMY_VERSION = "2026-11-27-v1.0";

  // Canonical skill entries: [canonicalName, category, aliases[], options]
  // options.ambiguous: true requires technical/section context (e.g. C, R, Go, IT, Spring, React, Excel, Oracle, Azure)
  const RAW_SKILLS = [
    // Programming Languages
    ["JavaScript", "Programming Languages", ["js", "ecmascript", "es6", "es2015"]],
    ["TypeScript", "Programming Languages", ["ts"]],
    ["Python", "Programming Languages", ["py", "python3"]],
    ["Java", "Programming Languages", ["jdk", "j2ee", "core java"], { negativeContext: /\bjava\s+(?:island|sea|coffee|beans)\b/i }],
    ["C++", "Programming Languages", ["cpp", "c/c++"]],
    ["C#", "Programming Languages", ["c-sharp", "csharp"]],
    ["C", "Programming Languages", ["c language", "ansi c"], { ambiguous: true }],
    ["Go", "Programming Languages", ["golang", "go language"], { ambiguous: true }],
    ["R", "Programming Languages", ["r language", "r programming", "rstudio"], { ambiguous: true }],
    ["Rust", "Programming Languages", ["rust-lang"], { ambiguous: true }],
    ["Kotlin", "Programming Languages", []],
    ["Swift", "Programming Languages", [], { ambiguous: true }],
    ["PHP", "Programming Languages", []],
    ["Ruby", "Programming Languages", [], { ambiguous: true }],
    ["Scala", "Programming Languages", []],
    ["SQL", "Databases & Query Languages", ["structured query language"]],
    ["PL/SQL", "Databases & Query Languages", ["plsql"]],
    ["T-SQL", "Databases & Query Languages", ["tsql"]],
    ["Bash", "Programming Languages", ["shell scripting", "shell script"]],
    ["PowerShell", "Programming Languages", []],
    ["MATLAB", "Engineering Software", []],

    // Web & Mobile Development
    ["React Native", "Mobile Development", ["react-native"]],
    ["React", "Web Development", ["reactjs", "react.js"], { ambiguous: true }],
    ["Next.js", "Web Development", ["nextjs"]],
    ["Angular", "Web Development", ["angularjs", "angular.js"]],
    ["Vue.js", "Web Development", ["vuejs", "vue"]],
    ["HTML5", "Web Development", ["html"]],
    ["CSS3", "Web Development", ["css"]],
    ["Tailwind CSS", "Web Development", ["tailwindcss", "tailwind"]],
    ["Bootstrap", "Web Development", []],
    ["Redux", "Web Development", []],
    ["jQuery", "Web Development", []],
    ["Flutter", "Mobile Development", []],
    ["Android SDK", "Mobile Development", ["android development", "android"]],
    ["iOS Development", "Mobile Development", ["ios"]],

    // Backend Development
    ["Node.js", "Backend Development", ["nodejs", "node js"]],
    ["Express.js", "Backend Development", ["expressjs", "express"]],
    ["Spring Boot", "Backend Development", ["springboot"]],
    ["Spring Framework", "Backend Development", ["spring mvc", "spring"]],
    ["FastAPI", "Backend Development", []],
    ["Django", "Backend Development", []],
    ["Flask", "Backend Development", []],
    [".NET", "Backend Development", ["dotnet", "asp.net", "asp.net core"]],
    ["REST APIs", "Backend Development", ["rest api", "restful apis", "restful api", "rest"]],
    ["GraphQL", "Backend Development", []],
    ["Microservices", "Backend Development", ["microservice architecture"]],
    ["gRPC", "Backend Development", []],

    // Databases
    ["PostgreSQL", "Databases", ["postgres", "psql"]],
    ["MySQL", "Databases", []],
    ["Microsoft SQL Server", "Databases", ["mssql", "sql server"]],
    ["Oracle Database", "Databases", ["oracle db", "oracle sql"]],
    ["MongoDB", "Databases", ["mongo"]],
    ["Redis", "Databases", []],
    ["SQLite", "Databases", []],
    ["Cassandra", "Databases", []],
    ["Elasticsearch", "Databases", ["elastic search"]],
    ["DynamoDB", "Databases", []],
    ["Firebase", "Databases", ["firestore"]],

    // Cloud & DevOps
    ["Amazon Web Services", "Cloud Computing", ["aws"]],
    ["Microsoft Azure", "Cloud Computing", ["azure"], { ambiguous: true }],
    ["Google Cloud Platform", "Cloud Computing", ["gcp", "google cloud"]],
    ["Docker", "DevOps", ["docker containers"]],
    ["Kubernetes", "DevOps", ["k8s"]],
    ["Terraform", "DevOps", []],
    ["Ansible", "DevOps", []],
    ["Jenkins", "DevOps", []],
    ["GitHub Actions", "DevOps", []],
    ["CI/CD", "DevOps", ["ci cd", "continuous integration", "continuous deployment"]],
    ["Linux", "Operating Systems", ["ubuntu", "centos", "debian", "rhel"]],
    ["Nginx", "DevOps", []],

    // Tools & Testing
    ["Git", "Development Tools", ["git version control"]],
    ["GitHub", "Development Tools", []],
    ["GitLab", "Development Tools", []],
    ["Postman", "Development Tools", []],
    ["Jira", "Development Tools", []],
    ["Playwright", "Testing", []],
    ["Selenium", "Testing", []],
    ["Cypress", "Testing", []],
    ["JUnit", "Testing", []],
    ["Jest", "Testing", []],
    ["Pytest", "Testing", []],
    ["Object-Oriented Programming", "Programming", ["object oriented programming", "oop"]],
    ["Data Structures and Algorithms", "Programming", ["data structures & algorithms", "dsa"]],
    ["Data Structures", "Programming", []],
    ["Algorithms", "Programming", []],
    ["Problem Solving", "Professional", ["problem-solving"]],
    ["Software Testing", "Testing", []],
    ["Debugging", "Testing", ["debugged", "debug"]],
    ["Mockito", "Testing", []],
    ["Agile", "Delivery", []],
    ["Scrum", "Delivery", []],
    ["Kanban", "Delivery", []],
    ["REST API Development", "Engineering", ["developing rest apis", "building rest apis", "built rest apis", "developed rest apis", "designing rest apis"]],
    ["API Response Testing", "Testing", ["testing API responses", "tested API responses", "API response validation", "validated API responses"]],
    ["Role-Based Access Control", "Security", ["RBAC", "role based access control"]],
    ["Exception Handling", "Programming", []],
    ["Collections", "Programming", ["Java Collections", "Collections Framework"]],
    ["OCI Foundations Certification", "Cloud Computing", ["Oracle Cloud Infrastructure Foundations Associate", "OCI Foundations Associate", "Oracle Cloud Infrastructure Foundations certification"]],
    ["API Testing", "Testing", ["testing apis", "tested apis", "rest api testing", "tested rest apis"]],
    ["Inventory Management", "Retail", ["inventory control", "stock control"]],
    ["Sales Management", "Retail", []],
    ["Team Leadership", "Management", ["team supervision"]],
    ["Microservices", "Engineering", ["microservice architecture"]],
    ["Communication", "Professional", ["communication skills"]],
    ["Teamwork", "Professional", ["teamwork skills"]],
    ["Analytical Skills", "Professional", ["analytical thinking", "strong analytical"]],
    ["Customer Service", "Professional", ["customer support"]],
    ["Unit Testing", "Testing", ["unit tests"]],
    ["Integration Testing", "Testing", ["integration tests"]],

    // Data Analytics & AI/ML (domain skills)
    ["Power BI", "Data Analytics", ["powerbi"]],
    ["Tableau", "Data Analytics", []],
    ["Microsoft Excel", "Data Analytics", ["ms excel", "excel"], { ambiguous: true }],
    ["Pandas", "Data Analytics", []],
    ["NumPy", "Data Analytics", []],
    ["Apache Spark", "Data Analytics", ["pyspark", "spark"]],
    ["ETL", "Data Analytics", ["extract transform load"]],
    ["Data Visualization", "Data Analytics", []],
    ["Machine Learning", "AI & Machine Learning", ["ml"]],
    ["Deep Learning", "AI & Machine Learning", []],
    ["Natural Language Processing", "AI & Machine Learning", ["nlp"]],
    ["TensorFlow", "AI & Machine Learning", []],
    ["PyTorch", "AI & Machine Learning", []],
    ["Scikit-learn", "AI & Machine Learning", ["sklearn"]],

    // Cybersecurity & Networking
    ["Cybersecurity", "Cybersecurity", ["information security", "infosec", "appsec"]],
    ["OWASP Top 10", "Cybersecurity", ["owasp"]],
    ["Penetration Testing", "Cybersecurity", ["pentesting", "vapt"]],
    ["SIEM", "Cybersecurity", []],
    ["TCP/IP", "Networking", []],
    ["DNS", "Networking", []],
    ["HTTP/HTTPS", "Networking", ["http", "https"]],
    ["Firewalls", "Networking", ["firewall"]],

    // Electronics, Electrical, Mechanical, Civil & Engineering
    ["Embedded Systems", "Embedded Systems", ["embedded c"]],
    ["Verilog", "Electronics", ["systemverilog"]],
    ["VHDL", "Electronics", []],
    ["PCB Design", "Electronics", ["kicad", "altium"]],
    ["MATLAB", "Engineering Software", ["simulink"]],
    ["Power Electronics", "Electrical Engineering", ["switchgear", "substation", "power systems"]],
    ["Control Systems", "Electrical Engineering", ["scada", "plc"]],
    ["Arduino", "Embedded Systems", []],
    ["Raspberry Pi", "Embedded Systems", []],
    ["AutoCAD", "Engineering Software", ["autocad 2d", "autocad 3d"]],
    ["SolidWorks", "Engineering Software", ["solid works"]],
    ["ANSYS", "Engineering Software", ["fea", "cfd"]],
    ["CATIA", "Engineering Software", []],
    ["STAAD.Pro", "Civil Engineering", ["staad pro", "etabs"]],
    ["Revit", "Civil Engineering", ["bim", "primavera p6", "primavera"]],
    ["Structural Analysis", "Civil Engineering", ["quantity surveying", "estimation"]],
    ["PLC Programming", "Manufacturing", ["plc", "scada"]],
    ["Lean Manufacturing", "Manufacturing", ["six sigma", "kaizen", "5s", "quality control"]],

    // Non-Technical & Business Domains (preserving exact tool identity)
    ["Financial Accounting", "Accounting & Finance", ["accounting", "bookkeeping", "general ledger"]],
    ["TallyPrime", "Accounting & Finance", ["tally", "tally erp 9", "tally erp"]],
    ["GST Filing", "Accounting & Finance", ["gst", "goods and services tax"]],
    ["TDS Compliance", "Accounting & Finance", ["tds"]],
    ["Auditing", "Accounting & Finance", ["statutory audit", "internal audit", "tax audit"]],
    ["Bank Reconciliation", "Accounting & Finance", ["reconciliation", "account reconciliation"]],
    ["Accounts Payable", "Accounting & Finance", ["ap"]],
    ["Accounts Receivable", "Accounting & Finance", ["ar"]],
    ["Financial Modeling", "Finance", ["financial analysis", "valuation"]],
    ["QuickBooks", "Accounting & Finance", []],
    ["SAP FICO", "Accounting & Finance", ["sap"]],
    ["Retail Banking", "Banking", ["kyc", "aml", "loan processing", "credit underwriting"]],
    ["Insurance Operations", "Insurance", ["underwriting", "claims processing", "policy administration", "actuarial"]],
    ["B2B Sales", "Sales", ["enterprise sales", "saas sales", "account management"]],
    ["Lead Generation", "Sales", ["prospecting", "cold calling"]],
    ["Salesforce", "Sales", ["salesforce crm"], { parent: "CRM" }],
    ["HubSpot", "Sales", ["hubspot crm"], { parent: "CRM" }],
    ["CRM", "Sales", ["customer relationship management", "zoho crm"]],
    ["Search Engine Optimization", "Marketing", ["seo"]],
    ["Search Engine Marketing", "Marketing", ["sem", "google ads"]],
    ["Social Media Marketing", "Marketing", ["smm"]],
    ["Content Marketing", "Marketing", ["content strategy"]],
    ["Google Analytics", "Marketing", ["ga4"]],
    ["Talent Acquisition", "Human Resources", ["recruitment", "recruiting", "sourcing"]],
    ["Employee Onboarding", "Human Resources", ["onboarding"]],
    ["Employee Relations", "Human Resources", []],
    ["Workday", "Human Resources", ["workday hcm"]],
    ["HR Operations", "Human Resources", ["human resources", "payroll", "hris"]],
    ["Customer Support", "Customer Service", ["customer service", "zendesk", "freshdesk", "ticketing"]],
    ["Retail Operations", "Retail", ["merchandising", "pos", "store operations", "visual merchandising"]],
    ["Supply Chain Management", "Logistics & Supply Chain", ["supply chain", "procurement", "inventory management"]],
    ["Logistics Operations", "Logistics & Supply Chain", ["logistics", "dispatch", "warehouse management"]],
    ["Operations Management", "Operations", ["process improvement", "vendor management", "sop"]],
    ["Project Management", "Project Management", []],
    ["Business Analysis", "Business Analysis", ["requirement gathering", "brd", "frd"]],
    ["Office Administration", "Administration", ["ms office", "microsoft office", "data entry", "executive assistance"]],
    ["Contract Management", "Legal Operations", ["legal compliance", "contract review"]],
    ["Clinical Documentation", "Healthcare", ["ehr", "emr", "hipaa", "medical coding", "clinical trials"]],
    ["Curriculum Design", "Education", ["lesson planning", "classroom management", "teaching"]],
    ["Communication", "Communication & Leadership", ["verbal communication", "written communication", "stakeholder management"]],
    ["Leadership", "Communication & Leadership", ["team leadership", "mentoring", "people management"]]
  ];

  // Build normalized lookup structures sorted longest-term-first
  const TERM_ENTRIES = [];
  const CANONICAL_BY_KEY = new Map();

  for (const row of RAW_SKILLS) {
    const [canonical, category, aliases, opts = {}] = row;
    const allSurface = [canonical, ...(aliases || [])];
    CANONICAL_BY_KEY.set(canonical.toLowerCase(), { canonical, category, opts });
    for (const surface of allSurface) {
      TERM_ENTRIES.push({
        surface,
        lower: surface.toLowerCase(),
        canonical,
        category,
        ambiguous: Boolean(opts.ambiguous),
        negativeContext: opts.negativeContext || null
      });
    }
  }
  TERM_ENTRIES.sort((a, b) => b.lower.length - a.lower.length);

  function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  function buildBoundaryRegex(termLower) {
    const esc = escapeRegex(termLower);
    const startBound = /^[a-z0-9]/.test(termLower) ? "(?<![a-z0-9_.+#-])" : "";
    const endBound = /[a-z0-9]$/.test(termLower) ? "(?![a-z0-9_+#-])" : "(?![a-z0-9_])";
    return new RegExp(`${startBound}${esc}${endBound}`, "gi");
  }

  // Precompile regexes once
  for (const entry of TERM_ENTRIES) {
    entry.regex = buildBoundaryRegex(entry.lower);
  }

  const TECH_CONTEXT_RE = /\b(programming|language|languages|developer|engineer|software|backend|frontend|stack|framework|code|coding|script|scripting|api|database|analytics|statistical|statistics|cloud|devops|compiler|runtime)\b/i;

  function hasSkillContext(text, matchIndex, termLower, isSkillsSection) {
    if (isSkillsSection) return true;
    const windowStart = Math.max(0, matchIndex - 80);
    const windowEnd = Math.min(text.length, matchIndex + termLower.length + 80);
    const snippet = text.slice(windowStart, windowEnd);

    if (termLower === "c" || termLower === "r" || termLower === "go") {
      // Require explicit list separator or technical neighbor for 1-2 char ambiguous tokens
      const listPattern = /(?:,|\/|\||;|\band\b|\bor\b|\bwith\b|\bin\b|\busing\b)/i;
      if (!TECH_CONTEXT_RE.test(snippet)) return false;
      if (termLower === "go" && /\b(?:to\s+go|go\s+to|go\s+live|go\s+beyond|go\s+through|go\s+ahead)\b/i.test(snippet)) return false;
      return listPattern.test(snippet) || TECH_CONTEXT_RE.test(snippet);
    }
    if (termLower === "excel") {
      if (/\bexcel\s+(?:at|in)\b/i.test(snippet)) return false;
      return true;
    }
    if (termLower === "react") {
      if (/\breact\s+(?:to|quickly|under|with\s+empathy)\b/i.test(snippet)) return false;
      return true;
    }
    if (termLower === "spring") {
      if (/\b(?:spring\s+(?:20\d{2}|semester|break|internship)|in\s+spring)\b/i.test(snippet)) return false;
      return true;
    }
    if (termLower === "azure") {
      if (/\bazure\s+(?:sky|blue|color)\b/i.test(snippet)) return false;
      return true;
    }
    if (termLower === "swift" || termLower === "ruby" || termLower === "rust") {
      return TECH_CONTEXT_RE.test(snippet) || /[,/|;]/.test(snippet);
    }
    return true;
  }

  /**
   * Extract normalized skills from text with token-boundary, longest-phrase-first, and context checks.
   * Returns array of { canonical, category, matchedSurface, index, confidence }.
   */
  function extractSkillsFromText(text, options = {}) {
    if (!text || typeof text !== "string") return [];
    const isSkillsSection = Boolean(options.isSkillsSection);
    const occupied = []; // [start, end] spans already claimed by longer phrases
    const found = new Map();

    const overlaps = (s, e) => occupied.some(([os, oe]) => s < oe && e > os);

    for (const entry of TERM_ENTRIES) {
      entry.regex.lastIndex = 0;
      let m;
      while ((m = entry.regex.exec(text)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (overlaps(start, end)) continue;

        if (entry.negativeContext) {
          const win = text.slice(Math.max(0, start - 30), Math.min(text.length, end + 30));
          if (entry.negativeContext.test(win)) continue;
        }
        if (entry.ambiguous && !hasSkillContext(text, start, entry.lower, isSkillsSection)) {
          continue;
        }

        occupied.push([start, end]);
        if (!found.has(entry.canonical)) {
          found.set(entry.canonical, {
            canonical: entry.canonical,
            category: entry.category,
            matchedSurface: m[0],
            index: start,
            confidence: isSkillsSection ? "high" : (entry.ambiguous ? "medium" : "high")
          });
        }
      }
    }
    return Array.from(found.values());
  }

  /**
   * Parse an explicit Skills section line/block, preserving unknown user-defined skills
   * alongside recognized taxonomy entries.
   */
  function parseExplicitSkillList(rawText) {
    if (!rawText || typeof rawText !== "string") return { recognized: [], userDefined: [], grouped: [] };
    const recognizedMap = new Map();
    const userDefined = [];
    const groupedMap = new Map();

    const lines = rawText.split(/\r?\n/).map(l => l.replace(/^[•◦▪\-*]\s*/, "").trim()).filter(Boolean);
    for (const line of lines) {
      let categoryLabel = null;
      let body = line;
      const catMatch = line.match(/^([A-Za-z0-9 &/+_-]{2,40}):\s*(.+)$/);
      if (catMatch) {
        categoryLabel = catMatch[1].trim();
        body = catMatch[2].trim();
      }
      const tokens = body.split(/[,;|•]+/).map(t => t.trim()).filter(t => t.length >= 1 && t.length <= 60);
      for (const tok of tokens) {
        const hits = extractSkillsFromText(tok, { isSkillsSection: true });
        if (hits.length > 0) {
          for (const h of hits) {
            if (!recognizedMap.has(h.canonical)) recognizedMap.set(h.canonical, h);
            const cat = categoryLabel || h.category;
            if (!groupedMap.has(cat)) groupedMap.set(cat, new Set());
            groupedMap.get(cat).add(h.canonical);
          }
        } else if (!/^\d+$/.test(tok) && tok.length >= 2) {
          userDefined.push(tok);
          const cat = categoryLabel || "Other Skills";
          if (!groupedMap.has(cat)) groupedMap.set(cat, new Set());
          groupedMap.get(cat).add(tok);
        }
      }
    }

    return {
      recognized: Array.from(recognizedMap.values()),
      userDefined: Array.from(new Set(userDefined)),
      grouped: Array.from(groupedMap.entries()).map(([category, set]) => ({
        category,
        items: Array.from(set)
      }))
    };
  }

  return {
    TAXONOMY_VERSION,
    extractSkillsFromText,
    parseExplicitSkillList,
    CANONICAL_BY_KEY
  };
});
