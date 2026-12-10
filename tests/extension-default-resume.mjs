import assert from "node:assert/strict";
import { prepareTargetedResume } from "../extension/targeted-resume-client.js";

const job = { tabId: 51, url: "https://careers.example.test/apply", description: "" };
const requests = [];
globalThis.chrome = {
  tabs: { query: async () => [{ id: job.tabId, url: job.url }] },
  runtime: { sendMessage: async message => {
    requests.push(message);
    return { ok: true, fileData: "JVBERi0xLjQ=", fileName: "Resume.pdf" };
  } }
};
await assert.rejects(prepareTargetedResume(job, "F01", () => true), /job description/);
const result = await prepareTargetedResume(job, "F01", () => true, "", true);
assert.equal(result.fileName, "Resume.pdf");
assert.equal(requests.length, 1);
assert.equal(requests[0].baseline, true);
assert.equal(requests[0].jdText, "");
console.log("PASS default resume can be prepared without a job description.");
