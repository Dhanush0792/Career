let prepared;
let pending;

async function activeTabForJob(job, role, baseline) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || job.tabId !== tab.id || job.url !== tab.url || (!baseline && !role && !job.description?.trim())) {
    throw new Error("Load a job description from the active application before generating a resume.");
  }
  return tab;
}

export async function prepareTargetedResume(job, templateId, isCurrent, role = "", baseline = false) {
  const tab = await activeTabForJob(job, role, baseline);
  if (!isCurrent()) throw new Error("The job, profile or template changed. Try again.");
  const key = JSON.stringify([tab.id, tab.url, job.description, templateId, role, baseline]);
  if (prepared?.key === key && prepared.isCurrent()) return prepared;
  if (pending?.key === key && pending.isCurrent()) return pending.promise;
  const promise = (async () => {
    const result = await chrome.runtime.sendMessage({
      type: "jobxapply:generateTargetedResume",
      templateId,
      jdText: job.description,
      role,
      baseline,
      operationId: crypto.randomUUID()
    });
    if (!result?.ok) throw new Error(result?.error || "Resume generation failed.");
    await activeTabForJob(job, role, baseline);
    if (!isCurrent()) throw new Error("The job, profile or template changed during generation. Try again.");
    prepared = { ...result, tabId: tab.id, url: tab.url, key, isCurrent };
    return prepared;
  })();
  pending = { key, promise, isCurrent };
  try {
    return await promise;
  } finally {
    if (pending?.promise === promise) pending = undefined;
  }
}

export function pdfObjectUrl(pdf) {
  const bytes = Uint8Array.from(atob(pdf.fileData), symbol => symbol.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
}

export function downloadTargetedResume(pdf) {
  const url = pdfObjectUrl(pdf);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdf.fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function previewTargetedResume(pdf) {
  const url = pdfObjectUrl(pdf);
  try {
    await chrome.tabs.create({ url, active: false });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

export async function attachExistingResume(file, job) {
  if (!file || file.size < 5 || file.size > 10 * 1024 * 1024) {
    throw new Error("Choose a PDF of 10 MB or less.");
  }
  if (await file.slice(0, 5).text() !== "%PDF-") throw new Error("Choose a valid PDF resume.");
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("The selected PDF could not be read."));
    reader.readAsDataURL(file);
  });
  await attachTargetedResume({
    fileName: file.name,
    fileData: dataUrl.split(",")[1],
    tabId: job.tabId,
    url: job.url,
    isCurrent: job.isCurrent
  });
}

export async function attachTargetedResume(pdf, documentKind = "resume") {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id !== pdf.tabId || tab.url !== pdf.url || !pdf.isCurrent()) {
    throw new Error("The active job changed. Attach on the original job page.");
  }
  const answer = await chrome.tabs.sendMessage(pdf.tabId, {
    type: "jobxapply:injectResumeFile",
    fileData: pdf.fileData,
    fileName: pdf.fileName,
    documentKind,
    expectedUrl: pdf.url
  }, { frameId: 0 });
  if (!answer?.ok) throw new Error(answer?.error || "Use Download PDF and attach the file manually.");
}
