(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.JXA_LayoutNormalizer = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_TEXT_CHARS = 250000;
  const MAX_PDF_PAGES = 25;
  const MAX_FILE_BYTES = 10 * 1024 * 1024;

  function validateUploadedFileBytes(fileName, arrayBuffer) {
    const name = String(fileName || "").toLowerCase();
    if (!arrayBuffer || arrayBuffer.byteLength === 0) {
      return { ok: false, code: "EMPTY_FILE", error: "The uploaded file is empty." };
    }
    if (arrayBuffer.byteLength > MAX_FILE_BYTES) {
      return { ok: false, code: "FILE_TOO_LARGE", error: "Choose a document smaller than 10 MB." };
    }
    const bytes = new Uint8Array(arrayBuffer.slice(0, 16));
    const ascii = String.fromCharCode(...bytes.slice(0, 8));

    if (name.endsWith(".doc") && !name.endsWith(".docx")) {
      return { ok: false, code: "UNSUPPORTED_LEGACY_DOC", error: "Legacy .doc binary format is not supported. Please save as .docx, text-based .pdf, or .txt." };
    }
    if (name.endsWith(".pdf")) {
      if (!ascii.startsWith("%PDF-")) {
        return { ok: false, code: "INVALID_PDF_SIGNATURE", error: "File does not have a valid PDF signature (%PDF-)." };
      }
      return { ok: true, format: "pdf" };
    }
    if (name.endsWith(".docx")) {
      if (!(bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04)) {
        return { ok: false, code: "INVALID_DOCX_SIGNATURE", error: "File does not have a valid DOCX ZIP signature." };
      }
      // Validate DOCX internal OOXML structure (must contain word/document.xml or [Content_Types].xml)
      const fullBytes = new Uint8Array(arrayBuffer);
      const scanLen = Math.min(fullBytes.length, 262144);
      let asciiProbe = "";
      for (let i = 0; i < scanLen; i++) {
        const c = fullBytes[i];
        asciiProbe += (c >= 32 && c <= 126) ? String.fromCharCode(c) : " ";
      }
      if (!asciiProbe.includes("word/document.xml") && !asciiProbe.includes("[Content_Types].xml")) {
        return { ok: false, code: "INVALID_DOCX_STRUCTURE", error: "ZIP archive is missing required DOCX structure (word/document.xml)." };
      }
      return { ok: true, format: "docx" };
    }
    if (name.endsWith(".txt")) {
      return { ok: true, format: "txt" };
    }
    return { ok: false, code: "UNSUPPORTED_FORMAT", error: "Supported formats are text-based PDF, DOCX, and TXT." };
  }

  function normalizeUnicodeAndTypography(raw) {
    if (!raw || typeof raw !== "string") return "";
    let s = raw.normalize("NFKC");
    s = s
      .replace(/\u00A0/g, " ")
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, "\"")
      .replace(/\uFB01/g, "fi")
      .replace(/\uFB02/g, "fl")
      .replace(/\uFB00/g, "ff")
      .replace(/\uFB03/g, "ffi")
      .replace(/\uFB04/g, "ffl");
    // Normalize exotic bullet glyphs to standard bullet '• '
    s = s.replace(/^([ \t]*)[◦▪▫●○■□➤➢➣✓✔➔➜–]\s+/gm, "$1• ");
    return s;
  }

  /**
   * Reconstruct wrapped sentences and hyphenated line endings without merging
   * separate bullets, headings, or blank-line paragraphs.
   */
  function reconstructWrappedLines(text, isSectionHeading = () => false) {
    const lines = normalizeUnicodeAndTypography(text).split("\n");
    const out = [];
    const isBullet = (l) => /^\s*(?:•|-|\*|\d+[.)])\s+/.test(l);
    const isKeyValueLabel = (l) => /^[A-Za-z][A-Za-z0-9 &/+-]{1,32}:\s+\S/.test(l.trim());
    const isHeadingLike = (l) => {
      const t = l.trim();
      if (!t || t.length > 55) return false;
      if (isSectionHeading(t) || /^[A-Z][A-Z0-9 &/+_-]{2,}$/.test(t)) return true;
      if (/^[A-Za-z][A-Za-z &/+-]{1,40}:$/.test(t)) return true;
      return false;
    };

    for (let i = 0; i < lines.length; i++) {
      const cur = lines[i].replace(/[ \t]+/g, " ").trimEnd();
      const trimmed = cur.trim();
      if (!trimmed) {
        if (out.length && out[out.length - 1] !== "") out.push("");
        continue;
      }
      if (out.length === 0 || out[out.length - 1] === "" || isBullet(trimmed) || isHeadingLike(trimmed) || isKeyValueLabel(trimmed)) {
        out.push(trimmed);
        continue;
      }
      const prev = out[out.length - 1];
      if (isHeadingLike(prev) || isKeyValueLabel(prev)) {
        out.push(trimmed);
        continue;
      }
      // Hyphenated word wrap across lines: "applica-" + "tion" -> "application"
      if (/[a-zA-Z]-$/.test(prev) && /^[a-z]/.test(trimmed)) {
        out[out.length - 1] = prev.slice(0, -1) + trimmed;
        continue;
      }
      // Wrapped sentence continuation: previous line doesn't end in terminal punctuation or date
      const endsWithTerminal = /[.!?:;)]$/.test(prev) || /\b(?:19|20)\d{2}\s*$/.test(prev) || /\bpresent\s*$/i.test(prev);
      const startsLowerOrContinuation = !endsWithTerminal && (/^[a-z,]/.test(trimmed) || (isBullet(prev) && prev.length > 65 && /^(?:and|or|with|using)\b/i.test(trimmed)));
      if (startsLowerOrContinuation) {
        out[out.length - 1] = prev + " " + trimmed;
      } else {
        out.push(trimmed);
      }
    }
    return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }

  /**
   * Cluster PDF.js items on a single page into visual lines and handle full-width header bands
   * above 2-column / sidebar bodies.
   */
  function reconstructPdfPage(textContent, annotations = []) {
    if (!textContent || !Array.isArray(textContent.items) || textContent.items.length === 0) {
      return { text: "", lines: [], links: [], charCount: 0 };
    }
    const rawItems = [];
    for (const raw of textContent.items) {
      if (!raw) continue;
      const str = typeof raw.str === "string" ? raw.str : "";
      if (!str.trim() && !raw.hasEOL) continue;
      const tx = raw.transform ? raw.transform[4] : 0;
      const ty = raw.transform ? raw.transform[5] : 0;
      const h = raw.height || (raw.transform ? Math.abs(raw.transform[0]) : 11) || 11;
      const w = raw.width || (str.length * (h * 0.48));
      rawItems.push({ str, x: tx, y: ty, w, h, hasEOL: Boolean(raw.hasEOL), fontName: raw.fontName || "" });
    }
    if (!rawItems.length) return { text: "", lines: [], links: [], charCount: 0 };

    const clusterLines = (items) => {
      if (!items.length) return [];
      const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
      const lines = [];
      for (const it of sorted) {
        const tol = Math.max(3.2, it.h * 0.42);
        let target = null;
        for (const ln of lines) {
          if (Math.abs(ln.y - it.y) <= tol) { target = ln; break; }
        }
        if (target) {
          target.items.push(it);
        } else {
          lines.push({ y: it.y, h: it.h, items: [it] });
        }
      }
      lines.sort((a, b) => b.y - a.y);
      return lines.map(ln => {
        ln.items.sort((a, b) => a.x - b.x);
        let text = "";
        let prevEnd = null;
        for (const it of ln.items) {
          if (prevEnd !== null) {
            const gap = it.x - prevEnd;
            if (gap > it.h * 2.2) text += "  ";
            else if (gap > it.h * 0.16 && !text.endsWith(" ") && !it.str.startsWith(" ")) text += " ";
          }
          text += it.str;
          prevEnd = it.x + it.w;
        }
        return { y: ln.y, h: ln.h, text: text.trim() };
      }).filter(l => l.text.length > 0);
    };

    // Detect if a vertical gutter splits the page (or lower body below a full-width header)
    let minX = Infinity, maxX = -Infinity, maxY = -Infinity, minY = Infinity;
    for (const it of rawItems) {
      if (it.x < minX) minX = it.x;
      if (it.x + it.w > maxX) maxX = it.x + it.w;
      if (it.y > maxY) maxY = it.y;
      if (it.y < minY) minY = it.y;
    }
    const pageW = maxX - minX;
    const pageH = maxY - minY;

    let splitResult = null;
    if (pageW > 220 && rawItems.length >= 6) {
      // Test full-page split AND split below top 35% header band
      const headerCutoffs = [maxY + 1, maxY - pageH * 0.18, maxY - pageH * 0.25, maxY - pageH * 0.34];
      for (const cutoffY of headerCutoffs) {
        const bodyItems = rawItems.filter(it => it.y <= cutoffY);
        if (bodyItems.length < 4) continue;
        for (let frac = 0.24; frac <= 0.70; frac += 0.04) {
          const cx = minX + pageW * frac;
          let crossed = 0, left = 0, right = 0;
          let maxLeftEnd = -Infinity, minRightStart = Infinity;
          for (const it of bodyItems) {
            if (it.x < cx && (it.x + it.w) > cx) crossed++;
            else if (it.x + it.w <= cx) {
              left++;
              if (it.x + it.w > maxLeftEnd) maxLeftEnd = it.x + it.w;
            } else {
              right++;
              if (it.x < minRightStart) minRightStart = it.x;
            }
          }
          const gutterWidth = minRightStart - maxLeftEnd;
          if (crossed === 0 && left >= 2 && right >= 2 && gutterWidth >= 14) {
            splitResult = { cutoffY, cx };
            break;
          }
        }
        if (splitResult) break;
      }
    }

    let orderedLines = [];
    if (splitResult) {
      const headerItems = rawItems.filter(it => it.y > splitResult.cutoffY);
      const leftItems = rawItems.filter(it => it.y <= splitResult.cutoffY && (it.x + it.w) <= splitResult.cx);
      const rightItems = rawItems.filter(it => it.y <= splitResult.cutoffY && it.x >= splitResult.cx);
      orderedLines = [
        ...clusterLines(headerItems),
        ...clusterLines(leftItems),
        ...clusterLines(rightItems)
      ];
    } else {
      orderedLines = clusterLines(rawItems);
    }

    const links = (annotations || [])
      .filter(a => a && a.subtype === "Link" && typeof a.url === "string" && /^https?:\/\/|^mailto:/i.test(a.url))
      .map(a => a.url);

    const text = orderedLines.map(l => l.text).join("\n");
    return { text, lines: orderedLines, links, charCount: text.replace(/\s+/g, "").length };
  }

  /**
   * Reconstruct multi-page PDF text, removing repeated page headers/footers & page numbers
   * only when confidently identified across >= 2 pages.
   */
  function reconstructMultiPagePdf(pageResults) {
    if (!Array.isArray(pageResults) || !pageResults.length) {
      return { text: "", totalChars: 0, pageCount: 0, links: [], isImageOnly: true };
    }
    const pages = pageResults.slice(0, MAX_PDF_PAGES);
    const totalChars = pages.reduce((acc, p) => acc + (p.charCount || 0), 0);
    if (totalChars < 30) {
      return { text: "", totalChars, pageCount: pages.length, links: [], isImageOnly: true };
    }

    if (pages.length >= 2) {
      const firstLines = pages.map(p => p.lines?.[0]?.text || "").filter(Boolean);
      const lastLines = pages.map(p => p.lines?.[p.lines.length - 1]?.text || "").filter(Boolean);
      const topFreq = new Map();
      const botFreq = new Map();
      firstLines.forEach(t => topFreq.set(t, (topFreq.get(t) || 0) + 1));
      lastLines.forEach(t => botFreq.set(t, (botFreq.get(t) || 0) + 1));

      for (const p of pages) {
        if (p.lines.length > 2 && (topFreq.get(p.lines[0].text) || 0) >= 2 && p.lines[0].text.length < 80) {
          p.lines.shift();
        }
        if (p.lines.length > 2) {
          const lastTxt = p.lines[p.lines.length - 1].text;
          if ((botFreq.get(lastTxt) || 0) >= 2 || /^page\s+\d+(?:\s+of\s+\d+)?$/i.test(lastTxt)) {
            p.lines.pop();
          }
        }
      }
    }

    const allLinks = Array.from(new Set(pages.flatMap(p => p.links || [])));
    const combined = pages.map(p => p.lines.map(l => l.text).join("\n")).join("\n\n");
    const normalized = reconstructWrappedLines(combined).slice(0, MAX_TEXT_CHARS);
    return {
      text: normalized,
      originalText: combined.slice(0, MAX_TEXT_CHARS),
      totalChars,
      pageCount: pages.length,
      links: allLinks,
      isImageOnly: false
    };
  }

  /**
   * Convert Mammoth HTML output (preserving headings, list items, tables, links) into structured plain text.
   */
  function extractStructuredTextFromDocxHtml(html, fallbackRawText = "") {
    if (!html || typeof html !== "string") {
      return { text: reconstructWrappedLines(fallbackRawText).slice(0, MAX_TEXT_CHARS), links: [] };
    }
    const links = [];
    const linkRe = /<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = linkRe.exec(html)) !== null) {
      if (/^https?:\/\/|^mailto:/i.test(m[1])) links.push(m[1]);
    }
    let s = html
      .replace(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/gi, "\n\n$1\n")
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, "\n• $1")
      .replace(/<tr[^>]*>([\s\S]*?)<\/tr>/gi, "\n$1")
      .replace(/<\/t[dh]>/gi, " | ")
      .replace(/<\/p>|<br\s*\/?>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, "\"")
      .replace(/&#39;/g, "'")
      .replace(/&nbsp;/g, " ");
    return {
      text: reconstructWrappedLines(s).slice(0, MAX_TEXT_CHARS),
      originalText: s.slice(0, MAX_TEXT_CHARS),
      links: Array.from(new Set(links))
    };
  }

  async function extractDocumentBytes(fileName, bytes, { pdf, docx, inspectPdfPage, signal } = {}) {
    signal?.throwIfAborted();
    const validation = validateUploadedFileBytes(fileName, bytes);
    if (!validation.ok) throw new Error(validation.error);
    const format = validation.format;
    if (format === "txt") {
      return { format, text: normalizeUnicodeAndTypography(new TextDecoder().decode(bytes)).slice(0, MAX_TEXT_CHARS), links: [] };
    }
    if (format === "docx") {
      if (!docx) throw new Error("DOCX extraction is unavailable. Reload the page and try again.");
      const html = await docx.convertToHtml({ arrayBuffer: bytes }).catch(() => null);
      const raw = !html?.value ? await docx.extractRawText({ arrayBuffer: bytes }) : null;
      const extracted = extractStructuredTextFromDocxHtml(html?.value, raw?.value || "");
      return { format, ...extracted };
    }

    if (!pdf) throw new Error("PDF extraction is unavailable. Reload the page and try again.");
    const task = pdf.getDocument({ data: bytes.slice(0), isEvalSupported: false });
    let cleanup;
    const dispose = () => cleanup ||= task.destroy().catch(() => {});
    signal?.addEventListener("abort", dispose, { once: true });
    try {
      const doc = await task.promise;
      if (doc.numPages > MAX_PDF_PAGES) throw new Error(`Choose a PDF with at most ${MAX_PDF_PAGES} pages.`);
      const pages = [];
      for (let number = 1; number <= doc.numPages; number++) {
        const page = await doc.getPage(number);
        const content = await page.getTextContent({ normalizeWhitespace: true });
        const annotations = await page.getAnnotations().catch(() => []);
        pages.push(reconstructPdfPage(content, annotations));
        if (inspectPdfPage) await inspectPdfPage(page, content, number);
      }
      const result = reconstructMultiPagePdf(pages);
      if (result.isImageOnly) throw new Error("No readable text was found in this PDF. Upload a text-based PDF or DOCX.");
      return { format, ...result };
    } catch (error) {
      if (error.name === "PasswordException") {
        throw new Error("This PDF is password protected. Upload an unlocked copy.");
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", dispose);
      await dispose();
    }
  }

  return {
    MAX_TEXT_CHARS,
    MAX_PDF_PAGES,
    MAX_FILE_BYTES,
    extractDocumentBytes,
    validateUploadedFileBytes,
    normalizeUnicodeAndTypography,
    reconstructWrappedLines,
    reconstructPdfPage,
    reconstructMultiPagePdf,
    extractStructuredTextFromDocxHtml
  };
});
