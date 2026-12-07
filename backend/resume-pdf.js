/**
 * Pure Vanilla JS Multi-Page A4/Letter Vector PDF 1.4 Generator for JobXApply Resume Builder
 * Zero external dependencies, zero paid APIs, deterministic layout matching F01..E03.
 * Supports Standard-14 Times & Helvetica fonts, WinAnsiEncoding, clickable URI links,
 * right-aligned dates, adaptive typography, keep-with-next pagination, and clean ATS text extraction.
 */

const { routeTemplate, computeAdaptiveLayout } = require("./resume-engine");

const HELVETICA_W = {
  32: 278, 33: 278, 34: 355, 35: 556, 36: 556, 37: 889, 38: 667, 39: 191, 40: 333, 41: 333,
  42: 389, 43: 584, 44: 278, 45: 333, 46: 278, 47: 278, 48: 556, 49: 556, 50: 556, 51: 556,
  52: 556, 53: 556, 54: 556, 55: 556, 56: 556, 57: 556, 58: 278, 59: 278, 60: 584, 61: 584,
  62: 584, 63: 556, 64: 1015, 65: 667, 66: 667, 67: 722, 68: 722, 69: 667, 70: 611, 71: 778,
  72: 722, 73: 278, 74: 500, 75: 667, 76: 556, 77: 833, 78: 722, 79: 778, 80: 667, 81: 778,
  82: 722, 83: 667, 84: 611, 85: 722, 86: 667, 87: 944, 88: 667, 89: 667, 90: 611, 91: 278,
  92: 278, 93: 278, 94: 469, 95: 556, 96: 333, 97: 556, 98: 556, 99: 500, 100: 556, 101: 556,
  102: 278, 103: 556, 104: 556, 105: 222, 106: 222, 107: 500, 108: 222, 109: 833, 110: 556,
  111: 556, 112: 556, 113: 556, 114: 333, 115: 500, 116: 278, 117: 556, 118: 500, 119: 722,
  120: 500, 121: 500, 122: 500, 123: 334, 124: 260, 125: 334, 126: 584, default: 530
};

function hexToPdfRgb(hex) {
  const m = String(hex || "").match(/^#([0-9a-f]{6})$/i);
  if (!m) return "0 0 0";
  const r = parseInt(m[1].slice(0, 2), 16) / 255;
  const g = parseInt(m[1].slice(2, 4), 16) / 255;
  const b = parseInt(m[1].slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

function escPdf(str) {
  let out = "";
  const s = String(str || "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/\u20B9/g, "INR ")
    .replace(/\u20AC/g, "EUR ")
    .replace(/\u00A0/g, " ");
  for (let i = 0; i < s.length; i++) {
    const code = s.charCodeAt(i);
    if (code === 0x2022 || code === 0x2023 || code === 0x25E6 || code === 0x2043 || code === 0x2219) {
      out += "\\225"; // WinAnsi bullet •
    } else if (code === 0x2013) {
      out += "\\226"; // WinAnsi en-dash –
    } else if (code === 0x2014) {
      out += "\\227"; // WinAnsi em-dash —
    } else if (code === 0x5C) {
      out += "\\\\";
    } else if (code === 0x28) {
      out += "\\(";
    } else if (code === 0x29) {
      out += "\\)";
    } else if ((code >= 0x20 && code <= 0x7E) || (code >= 0xA0 && code <= 0xFF)) {
      out += s[i];
    } else {
      const error = new Error("This PDF exporter cannot represent some characters in the selected content. The draft is intact.");
      error.code = "UNSUPPORTED_PDF_CHARACTERS";
      throw error;
    }
  }
  return out;
}

function measureWidth(text, fontSize, isBold = false, isSerif = false) {
  const s = String(text || "");
  let units = 0;
  for (let i = 0; i < s.length; i++) {
    units += HELVETICA_W[s.charCodeAt(i)] || HELVETICA_W.default;
  }
  const factor = (isBold ? 1.05 : 1.0) * (isSerif ? 0.94 : 1.0);
  return (units / 1000) * fontSize * factor;
}

function wrapLines(text, fontSize, maxWidth, isBold = false, isSerif = false) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const cand = `${cur} ${words[i]}`;
    if (measureWidth(cand, fontSize, isBold, isSerif) <= maxWidth) cur = cand;
    else {
      lines.push(cur);
      cur = words[i];
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function formatDateRangePdf(start, end, isCurrent) {
  const s = String(start || "").replace(/--+/g, "\u2013").trim();
  const e = isCurrent ? "Present" : String(end || "").replace(/--+/g, "\u2013").trim();
  if (s && e) return `${s} \u2013 ${e}`;
  return s || e || "";
}

function renderPass(normalized, tpl, layout) {
  const PAGE_W = layout.pageSize === "LETTER" ? 612.0 : 595.28;
  const PAGE_H = layout.pageSize === "LETTER" ? 792.0 : 841.89;
  const MARGIN = layout.marginIn * 72;
  const USABLE_WIDTH = PAGE_W - MARGIN * 2;
  const isSerif = layout.fontFamily !== "sans";
  const headRgb = hexToPdfRgb(layout.accentColor || tpl.headingColor);
  const bodySize = layout.bodySizePt;
  const lineH = bodySize * layout.lineHeight;
  const bulletGlyph = layout.bulletStyle === "none" ? "" : "\u2022";
  const pageBreaks = normalized.manualPageBreaks || {};

  const pages = [];
  let curOps = [];
  let curAnnots = [];
  let y = PAGE_H - MARGIN;

  const newPage = () => {
    if (curOps.length > 0) pages.push({ ops: curOps, annots: curAnnots });
    curOps = [];
    curAnnots = [];
    y = PAGE_H - MARGIN;
  };

  const ensureSpace = (neededPt) => {
    if (y - neededPt < MARGIN) newPage();
  };

  const drawText = (text, x, yPos, fontRef, size, rgb = "0 0 0") => {
    const clean = escPdf(text);
    if (!clean) return;
    curOps.push(`BT /${fontRef} ${size.toFixed(2)} Tf ${rgb} rg 1 0 0 1 ${x.toFixed(2)} ${yPos.toFixed(2)} Tm (${clean}) Tj ET`);
  };

  const addLinkAnnot = (x, yPos, width, height, url) => {
    if (!url || width <= 0) return;
    curAnnots.push({
      rect: [x, yPos - 2, x + width, yPos + height],
      uri: escPdf(url)
    });
  };

  // ── Header ──
  const fullName = String(normalized.contact.fullName || "").trim();
  if (fullName) {
    const nameSize = layout.nameSizePt;
    // PDF text coordinates use a baseline. Keep the top of the name inside the page margin.
    y -= nameSize;
    const nw = measureWidth(fullName, nameSize, true, isSerif);
    const nx = layout.headerAlign === "left" ? MARGIN : Math.max(MARGIN, (PAGE_W - nw) / 2);
    drawText(fullName, nx, y, "F2", nameSize);
    y -= tpl.showHeadline && normalized.professional.headline ? (nameSize * 0.85) : (nameSize * 0.95);
  }

  if (tpl.showHeadline && normalized.professional.headline) {
    const hl = normalized.professional.headline;
    const hw = measureWidth(hl, layout.headlineSizePt, false, isSerif);
    const hx = layout.headerAlign === "left" ? MARGIN : Math.max(MARGIN, (PAGE_W - hw) / 2);
    drawText(hl, hx, y, "F1", layout.headlineSizePt, "0.18 0.18 0.18");
    y -= 13;
  }

  const contactItems = [];
  if (normalized.contact.email) contactItems.push({ text: normalized.contact.email, url: `mailto:${normalized.contact.email}` });
  if (normalized.contact.phone) contactItems.push({ text: normalized.contact.phone, url: "" });
  if (normalized.contact.location) contactItems.push({ text: normalized.contact.location, url: "" });
  for (const l of (normalized.contact.links || [])) {
    contactItems.push({ text: l.label, url: l.url });
  }

  if (contactItems.length) {
    const cSize = layout.contactSizePt;
    const sep = " | ";
    const sepW = measureWidth(sep, cSize, false, isSerif);
    const rows = [];
    let row = [];
    let rowW = 0;
    for (const item of contactItems) {
      const iw = measureWidth(item.text, cSize, false, isSerif);
      const addW = row.length ? sepW + iw : iw;
      if (row.length && rowW + addW > USABLE_WIDTH) {
        rows.push({ items: row, width: rowW });
        row = [{ ...item, w: iw }];
        rowW = iw;
      } else {
        row.push({ ...item, w: iw });
        rowW += addW;
      }
    }
    if (row.length) rows.push({ items: row, width: rowW });

    for (const r of rows) {
      let cx = layout.headerAlign === "left" ? MARGIN : Math.max(MARGIN, (PAGE_W - r.width) / 2);
      r.items.forEach((it, idx) => {
        if (idx > 0) {
          drawText(sep, cx, y, "F1", cSize);
          cx += sepW;
        }
        drawText(it.text, cx, y, "F1", cSize);
        if (it.url) addLinkAnnot(cx, y, it.w, cSize, it.url);
        cx += it.w;
      });
      y -= 12.5;
    }
  }
  y -= 4;

  const drawSectionHeading = (title, minBodySpace = 22) => {
    // Keep-with-next: ensure heading + first body line/entry fit on current page
    ensureSpace(layout.headingSizePt + minBodySpace + layout.sectionSpacingPt);
    y -= layout.sectionSpacingPt;
    const label = tpl.sectionUppercase ? title.toUpperCase() : title;
    drawText(label, MARGIN, y, "F2", layout.headingSizePt, headRgb);
    if (layout.sectionRule) {
      const ruleY = y - 3;
      curOps.push(`${headRgb} RG 0.7 w ${MARGIN.toFixed(2)} ${ruleY.toFixed(2)} m ${(PAGE_W - MARGIN).toFixed(2)} ${ruleY.toFixed(2)} l S`);
      y -= (layout.headingSizePt + 4);
    } else {
      y -= (layout.headingSizePt + 3);
    }
  };

  const drawWrappedParagraph = (text, x, fontSize, maxW, fontRef = "F1", lh = lineH) => {
    const lines = wrapLines(text, fontSize, maxW, fontRef === "F2", isSerif);
    for (const ln of lines) {
      ensureSpace(lh);
      drawText(ln, x, y, fontRef, fontSize);
      y -= lh;
    }
  };

  const drawBullet = (text, indent = 12, fontSize = bodySize, bulletChar = bulletGlyph) => {
    const bx = MARGIN + indent;
    const tx = bulletChar ? bx + 9 : bx;
    const maxW = USABLE_WIDTH - indent - (bulletChar ? 9 : 0);
    const lines = wrapLines(text, fontSize, maxW, false, isSerif);
    if (!lines.length) return;
    ensureSpace(lineH);
    if (bulletChar) drawText(bulletChar, bx, y, "F1", fontSize);
    drawText(lines[0], tx, y, "F1", fontSize);
    y -= lineH;
    for (let i = 1; i < lines.length; i++) {
      ensureSpace(lineH);
      drawText(lines[i], tx, y, "F1", fontSize);
      y -= lineH;
    }
  };

  const vis = normalized.sectionVisibility || {};
  const customById = new Map((normalized.customSections || []).map(cs => [cs.id, cs]));

  for (const key of (normalized.sectionOrder || tpl.defaultSectionOrder)) {
    if (vis[key] === false) continue;
    if (pageBreaks[key] && curOps.length > 0) newPage();

    if (key === "summary" && normalized.professional.summary) {
      drawSectionHeading("Summary", lineH * 2);
      drawWrappedParagraph(normalized.professional.summary, MARGIN, bodySize, USABLE_WIDTH, "F1", lineH);
    } else if (key === "education") {
      const edus = (normalized.education || []).filter(e => e.selected !== false);
      if (edus.length) {
        drawSectionHeading("Education", lineH * 2.2);
        for (const e of edus) {
          const dt = formatDateRangePdf(e.startDate, e.endDate, e.pursuing);
          const dtW = dt ? measureWidth(dt, bodySize - 0.3, false, isSerif) : 0;
          const leftMax = USABLE_WIDTH - (dtW ? dtW + 12 : 0);
          const degLines = wrapLines(e.degree, bodySize, leftMax, true, isSerif);
          ensureSpace(lineH * 2);
          if (degLines.length) {
            drawText(degLines[0], MARGIN, y, "F2", bodySize);
            if (dt) drawText(dt, PAGE_W - MARGIN - dtW, y, "F1", bodySize - 0.3);
            y -= lineH;
            for (let i = 1; i < degLines.length; i++) {
              ensureSpace(lineH);
              drawText(degLines[i], MARGIN, y, "F2", bodySize);
              y -= lineH;
            }
          }
          if (e.institution || e.grade) {
            const grW = e.grade ? measureWidth(e.grade, bodySize - 0.3, false, isSerif) : 0;
            const instMax = USABLE_WIDTH - (grW ? grW + 12 : 0);
            const instLines = wrapLines(e.institution || "", bodySize - 0.2, instMax, false, isSerif);
            ensureSpace(lineH);
            drawText(instLines[0] || "", MARGIN, y, "F1", bodySize - 0.2);
            if (e.grade) drawText(e.grade, PAGE_W - MARGIN - grW, y, "F1", bodySize - 0.3);
            y -= lineH;
            for (let i = 1; i < instLines.length; i++) {
              ensureSpace(lineH);
              drawText(instLines[i], MARGIN, y, "F1", bodySize - 0.2);
              y -= lineH;
            }
          }
          for (const achievement of e.achievements || []) drawBullet(achievement);
          y -= layout.entrySpacingPt;
        }
      }
    } else if (key === "experience") {
      const exps = (normalized.experience || []).filter(e => e.selected !== false);
      if (exps.length) {
        drawSectionHeading("Experience", lineH * 2.2);
        for (const e of exps) {
          const title = [e.role, e.organization].filter(Boolean).join(" \u2013 ") + (e.employmentType && !String(e.role).toLowerCase().includes(e.employmentType.toLowerCase()) ? ` (${e.employmentType})` : "");
          const dt = formatDateRangePdf(e.startDate, e.endDate, e.current);
          const dtW = dt ? measureWidth(dt, bodySize - 0.3, false, isSerif) : 0;
          const leftMax = USABLE_WIDTH - (dtW ? dtW + 12 : 0);
          const titleLines = wrapLines(title, bodySize, leftMax, true, isSerif);
          ensureSpace(lineH * 2);
          if (titleLines.length) {
            drawText(titleLines[0], MARGIN, y, "F2", bodySize);
            if (dt) drawText(dt, PAGE_W - MARGIN - dtW, y, "F1", bodySize - 0.3);
            y -= lineH;
            for (let i = 1; i < titleLines.length; i++) {
              ensureSpace(lineH);
              drawText(titleLines[i], MARGIN, y, "F2", bodySize);
              y -= lineH;
            }
          }
          for (const b of (e.bullets || [])) drawBullet(b, 10, bodySize - 0.2, bulletGlyph);
          y -= layout.entrySpacingPt;
        }
      }
    } else if (key === "projects") {
      const projs = (normalized.projects || []).filter(p => p.selected !== false);
      if (projs.length) {
        drawSectionHeading("Projects", lineH * 2);
        for (const p of projs) {
          const url = p.liveUrl || p.githubUrl;
          const demoLabel = url ? "Demo" : "";
          const demoW = demoLabel ? measureWidth(demoLabel, bodySize - 0.8, false, isSerif) : 0;
          const techStr = (p.technologies || []).length ? ` (${p.technologies.join(", ")})` : "";
          const headerText = `${p.name}${techStr}`;
          const maxW = USABLE_WIDTH - (demoW ? demoW + 10 : 0);
          const hLines = wrapLines(headerText, bodySize, maxW, true, isSerif);
          ensureSpace(lineH * 1.8);
          if (hLines.length) {
            drawText(hLines[0], MARGIN, y, "F2", bodySize);
            if (url) {
              const dx = PAGE_W - MARGIN - demoW;
              drawText(demoLabel, dx, y, "F1", bodySize - 0.8);
              addLinkAnnot(dx, y, demoW, 10, url);
            }
            y -= lineH;
            for (let i = 1; i < hLines.length; i++) {
              ensureSpace(lineH);
              drawText(hLines[i], MARGIN, y, "F2", bodySize);
              y -= lineH;
            }
          }
          for (const b of (p.bullets || [])) drawBullet(b, 12, bodySize - 0.3, bulletGlyph);
          y -= Math.max(2, layout.entrySpacingPt - 1);
        }
      }
    } else if (key === "skills" && (normalized.skillGroups || []).length) {
      const groups = normalized.skillGroups.filter(g => g.items && g.items.length > 0);
      if (groups.length) {
        drawSectionHeading("Skills", lineH * 1.5);
        if (groups.length === 1 && groups[0].category === "Skills") {
          drawWrappedParagraph(groups[0].items.join(", "), MARGIN, bodySize - 0.2, USABLE_WIDTH, "F1", lineH);
        } else {
          for (const g of groups) {
            const label = `${g.category}: `;
            const full = `${label}${g.items.join(", ")}`;
            const lines = wrapLines(full, bodySize - 0.2, USABLE_WIDTH, false, isSerif);
            if (lines.length) {
              ensureSpace(lineH);
              if (lines[0].startsWith(label)) {
                const lw = measureWidth(label, bodySize - 0.2, true, isSerif);
                drawText(label, MARGIN, y, "F2", bodySize - 0.2);
                drawText(lines[0].slice(label.length), MARGIN + lw, y, "F1", bodySize - 0.2);
              } else {
                drawText(lines[0], MARGIN, y, "F1", bodySize - 0.2);
              }
              y -= lineH;
              for (let i = 1; i < lines.length; i++) {
                ensureSpace(lineH);
                drawText(lines[i], MARGIN, y, "F1", bodySize - 0.2);
                y -= lineH;
              }
            }
          }
        }
      }
    } else if (key === "certifications") {
      const certs = (normalized.certifications || []).filter(c => c.selected !== false);
      if (certs.length) {
        drawSectionHeading("Certifications", lineH * 1.5);
        for (const c of certs) {
          const text = [c.name, c.issuer, c.issueDate].filter(Boolean).join(" \u2013 ");
          drawBullet(text, 8, bodySize - 0.2, bulletGlyph);
        }
      }
    } else if (key === "achievements" && (normalized.achievements || []).length) {
      drawSectionHeading("Achievements", lineH * 1.5);
      for (const a of normalized.achievements) drawBullet(a, 8, bodySize - 0.2, bulletGlyph);
    } else if (key === "additional" && (normalized.additionalInformation || []).length) {
      drawSectionHeading("Additional Information", lineH * 1.5);
      for (const a of normalized.additionalInformation) drawBullet(a, 8, bodySize - 0.2, bulletGlyph);
    } else if (key === "languages" && (normalized.languages || []).length) {
      drawSectionHeading("Languages", lineH * 1.5);
      const line = normalized.languages.map(l => l.proficiency ? `${l.name} (${l.proficiency})` : l.name).join(", ");
      drawWrappedParagraph(line, MARGIN, bodySize - 0.2, USABLE_WIDTH, "F1", lineH);
    } else if (customById.has(key)) {
      const cs = customById.get(key);
      if (cs.selected !== false && (cs.paragraphs || (cs.items || []).length)) {
        drawSectionHeading(cs.title, lineH * 1.8);
        if (cs.paragraphs) drawWrappedParagraph(cs.paragraphs, MARGIN, bodySize - 0.1, USABLE_WIDTH, "F1", lineH);
        for (const it of (cs.items || [])) drawBullet(it, 8, bodySize - 0.2, bulletGlyph);
      }
    }
  }

  if (curOps.length > 0 || pages.length === 0) pages.push({ ops: curOps, annots: curAnnots });
  return { pages, PAGE_W, PAGE_H, isSerif };
}

function generateResumePdfBuffer(normalized, templateId) {
  const tpl = routeTemplate({ explicitTemplateId: templateId || normalized.templateId });
  const { layout } = computeAdaptiveLayout(normalized, tpl);
  let pass = renderPass(normalized, tpl, layout);

  // Widow/orphan overflow rebalance: if page 2 has <= 4 text ops and manualLayout is off,
  // tighten spacing within safe typography bounds to avoid a near-empty trailing page.
  const hasManualBreaks = Object.values(normalized.manualPageBreaks || {}).some(Boolean);
  if (!layout.manualLayout && !hasManualBreaks && pass.pages.length === 2 && pass.pages[1].ops.length <= 4) {
    const tighter = {
      ...layout,
      sectionSpacingPt: Math.max(6, layout.sectionSpacingPt - 2),
      entrySpacingPt: Math.max(3, layout.entrySpacingPt - 1.5),
      lineHeight: Math.max(1.12, layout.lineHeight - 0.06),
      bodySizePt: Math.max(9.5, layout.bodySizePt - 0.3)
    };
    const retry = renderPass(normalized, tpl, tighter);
    if (retry.pages.length === 1 || retry.pages[1].ops.length > pass.pages[1].ops.length) {
      pass = retry;
    }
  }

  const { pages, PAGE_W, PAGE_H, isSerif } = pass;
  const fontRegular = isSerif ? "Times-Roman" : "Helvetica";
  const fontBold = isSerif ? "Times-Bold" : "Helvetica-Bold";
  const fontItalic = isSerif ? "Times-Italic" : "Helvetica-Oblique";

  const objs = [];
  const addObj = (body) => {
    objs.push(body);
    return objs.length;
  };

  const catalogId = addObj("");
  const pagesId = addObj("");
  const f1Id = addObj(`<< /Type /Font /Subtype /Type1 /BaseFont /${fontRegular} /Encoding /WinAnsiEncoding >>`);
  const f2Id = addObj(`<< /Type /Font /Subtype /Type1 /BaseFont /${fontBold} /Encoding /WinAnsiEncoding >>`);
  const f3Id = addObj(`<< /Type /Font /Subtype /Type1 /BaseFont /${fontItalic} /Encoding /WinAnsiEncoding >>`);

  const pageIds = [];
  for (const pg of pages) {
    const streamStr = pg.ops.join("\n");
    const contentId = addObj(`<< /Length ${Buffer.byteLength(streamStr, "latin1")} >>\nstream\n${streamStr}\nendstream`);
    const annotIds = [];
    for (const a of pg.annots) {
      const aid = addObj(`<< /Type /Annot /Subtype /Link /Rect [${a.rect.map(n => n.toFixed(2)).join(" ")}] /Border [0 0 0] /A << /S /URI /URI (${a.uri}) >> >>`);
      annotIds.push(aid);
    }
    const annotsEntry = annotIds.length ? ` /Annots [${annotIds.map(id => `${id} 0 R`).join(" ")}]` : "";
    const pageId = addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R /F3 ${f3Id} 0 R >> >> /Contents ${contentId} 0 R${annotsEntry} >>`);
    pageIds.push(pageId);
  }

  objs[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`;

  const chunks = ["%PDF-1.4\n"];
  const offsets = [0];
  let bytePos = Buffer.byteLength(chunks[0], "latin1");
  for (let i = 0; i < objs.length; i++) {
    offsets.push(bytePos);
    const entry = `${i + 1} 0 obj\n${objs[i]}\nendobj\n`;
    chunks.push(entry);
    bytePos += Buffer.byteLength(entry, "latin1");
  }
  const xrefPos = bytePos;
  let xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objs.length; i++) {
    xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  const trailer = `trailer\n<< /Size ${objs.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  chunks.push(xref, trailer);

  return Buffer.from(chunks.join(""), "latin1");
}

function buildSanitizedPdfFilename(fullName, targetRole) {
  const safePart = (s) => String(s || "").replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  const parts = [safePart(fullName) || "Candidate", safePart(targetRole), "Resume"].filter(Boolean);
  return `${parts.join("_")}.pdf`;
}

module.exports = {
  generateResumePdfBuffer,
  buildSanitizedPdfFilename
};
