from pathlib import Path
import hashlib,json,zipfile
paths=[Path('frontend/jobxapply-extension.zip'),Path('backend/jobxapply-extension.zip'),Path('backend/jobxapply-edge-extension.zip')]
expected_hash = "33be7814b77fe5063ac622939ebe73e3251cc78e5c450407a9553b92eedd1a2c"
for p in paths:
 assert hashlib.sha256(p.read_bytes()).hexdigest() == expected_hash, p
 with zipfile.ZipFile(p) as z:
  assert z.testzip() is None
  assert json.loads(z.read('manifest.json'))['version']=='0.2.17'
  for n in z.namelist():
   if n.endswith('/'):continue
   assert 'mock' not in n.lower()
   archived, source = z.read(n), (Path('extension')/n).read_bytes()
   if Path(n).suffix in {'.html', '.js', '.css', '.json'}:
    # Git checkouts can normalize CRLF. The archive itself is pinned byte for byte above.
    archived, source = archived.replace(b'\r\n', b'\n'), source.replace(b'\r\n', b'\n')
   assert archived == source, n
  assert b'loadMockProfile' not in z.read('background.js')
print('PASS: all three ZIPs match intended source and omit mock module and handler')
