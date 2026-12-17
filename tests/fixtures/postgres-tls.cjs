const { execFileSync } = require("node:child_process");
const { appendFileSync, existsSync, readFileSync } = require("node:fs");
const { join } = require("node:path");

// Generate a disposable certificate for the production-mode server to verify.
module.exports = function configureFixtureTls(cluster) {
  const gitOpenSsl = "C:/Program Files/Git/usr/bin/openssl.exe";
  const openssl = process.env.JXA_TEST_OPENSSL || (existsSync(gitOpenSsl) ? gitOpenSsl : "openssl");
  execFileSync(openssl, ["req", "-new", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1",
    "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
    "-keyout", "fixture.key", "-out", "fixture.crt"], {
    cwd: cluster, stdio: "pipe", windowsHide: true, timeout: 15000
  });
  appendFileSync(join(cluster, "postgresql.conf"),
    "\nssl = on\nssl_cert_file = 'fixture.crt'\nssl_key_file = 'fixture.key'\n");
  return readFileSync(join(cluster, "fixture.crt"), "utf8");
};
