/**
 * Pure Vanilla JS Multi-Page A4/Letter Vector PDF 1.4 Generator for JobXApply Resume Builder
 * Zero external dependencies, zero paid APIs, deterministic layout matching F01..E03.
 * Supports Standard-14 Times & Helvetica fonts, WinAnsiEncoding, clickable URI links,
 * right-aligned dates, adaptive typography, keep-with-next pagination, and clean ATS text extraction.
 */

const { routeTemplate, computeAdaptiveLayout } = require("./resume-engine");

const { renderPass } = require("../frontend/assets/js/resume-layout-flow");

function generateResumePdfBuffer(normalized, templateId) {
  const tpl = routeTemplate({ explicitTemplateId: templateId || normalized.templateId });
  const { layout } = computeAdaptiveLayout(normalized, tpl);
  const pass = renderPass(normalized, tpl, layout);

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
