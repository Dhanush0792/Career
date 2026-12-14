function switchResumeTopTab(mode) {
  const tCreate = document.getElementById('res-tab-create');
  const tSaved = document.getElementById('res-tab-saved');
  const pSaved = document.getElementById('saved-resumes-panel');
  const intake = document.getElementById('resume-intake-screen');
  const ws = document.getElementById('resume-builder-app');
  if (mode === 'saved') {
    tCreate?.classList.remove('on');
    tSaved?.classList.add('on');
    if (pSaved) pSaved.style.display = 'block';
    if (intake) intake.style.display = 'none';
    if (ws) ws.style.display = 'none';
    if (typeof renderGeneratedResumesList === 'function') renderGeneratedResumesList();
  } else {
    tSaved?.classList.remove('on');
    tCreate?.classList.add('on');
    if (pSaved) pSaved.style.display = 'none';
    if (ws) ws.style.display = 'none';
    if (intake) intake.style.display = 'flex';
  }
}
