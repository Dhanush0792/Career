from pathlib import Path
import hashlib,json,zipfile
paths=[Path('frontend/jobxapply-extension.zip'),Path('backend/jobxapply-extension.zip'),Path('backend/jobxapply-edge-extension.zip')]
assert len({hashlib.sha256(p.read_bytes()).hexdigest() for p in paths})==1
for p in paths:
 with zipfile.ZipFile(p) as z:
  assert z.testzip() is None
  assert json.loads(z.read('manifest.json'))['version']=='0.2.12'
  for n in z.namelist():
   if n.endswith('/'):continue
   assert 'mock' not in n.lower()
   assert z.read(n)==(Path('extension')/n).read_bytes(),n
  assert b'loadMockProfile' not in z.read('background.js')
print('PASS: all three ZIPs match intended source and omit mock module and handler')
