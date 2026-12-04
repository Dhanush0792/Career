/**
 * JobXApply — Original WebGL Motion Ribbon
 * Sculpted layered contour ribbon with 5-stop JobXApply spectrum,
 * pointer responsiveness, Application Flow pulse sync, and reduced-motion fallback.
 */
(function () {
  const canvas = document.getElementById('jx-ribbon-canvas');
  const fallback = document.getElementById('jx-ribbon-fallback');
  if (!canvas) return;

  const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const saveData = navigator.connection && navigator.connection.saveData;

  function showFallback() {
    if (fallback) fallback.classList.add('is-visible');
    canvas.style.display = 'none';
  }

  if (prefersReduced || saveData) {
    showFallback();
    return;
  }

  const gl = canvas.getContext('webgl', { alpha: true, antialias: true, powerPreference: 'low-power' });
  if (!gl) {
    showFallback();
    return;
  }

  const vertSrc = `
    attribute vec2 a_pos;
    varying vec2 v_uv;
    void main() {
      v_uv = a_pos * 0.5 + 0.5;
      gl_Position = vec4(a_pos, 0.0, 1.0);
    }
  `;

  const fragSrc = `
    precision mediump float;
    varying vec2 v_uv;
    uniform float u_time;
    uniform vec2 u_res;
    uniform vec2 u_pointer;
    uniform float u_flow;
    uniform float u_variant;

    // Smooth value noise
    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
        mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
        u.y
      );
    }

    vec3 spectrum(float t) {
      vec3 c0 = vec3(1.000, 0.541, 0.239); // #FF8A3D Orange
      vec3 c1 = vec3(0.949, 0.275, 0.486); // #F2467C Pink
      vec3 c2 = vec3(0.478, 0.235, 1.000); // #7A3CFF Violet
      vec3 c3 = vec3(0.294, 0.302, 1.000); // #4B4DFF Indigo
      vec3 c4 = vec3(0.247, 0.816, 1.000); // #3FD0FF Cyan

      float s = clamp(t, 0.0, 1.0) * 4.0;
      if (s < 1.0) return mix(c0, c1, s);
      if (s < 2.0) return mix(c1, c2, s - 1.0);
      if (s < 3.0) return mix(c2, c3, s - 2.0);
      return mix(c3, c4, s - 3.0);
    }

    void main() {
      vec2 uv = v_uv;
      float aspect = u_res.x / max(u_res.y, 1.0);

      // Pointer parallax offset
      vec2 ptr = (u_pointer - 0.5) * 0.14;

      // Sculpted ribbon center curve: Variant A sweeps diagonally on right/center; Variant B arcs horizontally
      float baseCenter = mix(
        0.54 + (uv.x - 0.5) * 0.22,
        0.52 + sin(uv.x * 3.14159) * 0.06,
        u_variant
      );

      float wave1 = sin(uv.x * 4.2 - u_time * 0.48 + ptr.x * 2.5) * 0.075;
      float wave2 = cos(uv.x * 7.5 + u_time * 0.32 - ptr.y * 2.0) * 0.032;
      float n = (noise(vec2(uv.x * 3.2 - u_time * 0.18, uv.y * 2.2)) - 0.5) * 0.09;

      float center = baseCenter + wave1 + wave2 + n + ptr.y * 0.18;
      float dist = abs(uv.y - center);

      // Layered ribbon thickness & crisp silk folds
      float halfWidth = mix(0.25, 0.19, u_variant);
      float body = smoothstep(halfWidth, halfWidth * 0.18, dist);

      // Internal contour fold lines for architectural depth
      float fold = sin((uv.y - center) * 26.0 + uv.x * 5.0 - u_time * 0.7) * 0.5 + 0.5;
      float sheen = smoothstep(0.65, 0.98, fold) * 0.22;

      // Subtle traveling pulse synced to Application Flow progress
      float pulseDist = abs(uv.x - u_flow);
      float flowPulse = exp(-pulseDist * pulseDist * 28.0) * 0.22 * step(0.01, u_flow);

      // Color gradient along ribbon length + fold offset
      float colorPos = fract(uv.x * 0.82 + 0.08 + sin(u_time * 0.15) * 0.06 + (uv.y - center) * 0.65);
      vec3 col = spectrum(colorPos);
      col = mix(col, vec3(1.0), sheen + flowPulse * 0.5);

      // Horizontal edge fade so ribbon integrates cleanly into #FBFBFD
      float edgeFade = smoothstep(0.0, 0.14, uv.x) * smoothstep(1.0, 0.82, uv.x);
      // Keep left copy zone in Variant A calmer for crisp headline legibility
      float copyClearance = mix(smoothstep(0.18, 0.52, uv.x), 1.0, u_variant);

      float alpha = body * edgeFade * mix(0.35, 0.86, copyClearance) * mix(0.62, 0.48, u_variant);
      gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.85));
    }
  `;

  function compile(type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) return null;
    return sh;
  }

  const vs = compile(gl.VERTEX_SHADER, vertSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) {
    showFallback();
    return;
  }

  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    showFallback();
    return;
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const posLoc = gl.getAttribLocation(prog, 'a_pos');
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const uTime = gl.getUniformLocation(prog, 'u_time');
  const uRes = gl.getUniformLocation(prog, 'u_res');
  const uPtr = gl.getUniformLocation(prog, 'u_pointer');
  const uFlow = gl.getUniformLocation(prog, 'u_flow');
  const uVar = gl.getUniformLocation(prog, 'u_variant');

  let ptrX = 0.5, ptrY = 0.5, targetX = 0.5, targetY = 0.5;
  let flowProgress = 0.0;
  let variantVal = 0.0;
  let isVisible = true;
  let rafId = null;
  let start = performance.now();

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width * dpr));
    const h = Math.max(1, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function render(now) {
    if (!isVisible || document.hidden) {
      rafId = null;
      return;
    }
    resize();
    ptrX += (targetX - ptrX) * 0.06;
    ptrY += (targetY - ptrY) * 0.06;

    const t = (now - start) * 0.001;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(uTime, t);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform2f(uPtr, ptrX, ptrY);
    gl.uniform1f(uFlow, flowProgress);
    gl.uniform1f(uVar, variantVal);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    rafId = requestAnimationFrame(render);
  }

  function startLoop() {
    if (!rafId && isVisible && !document.hidden) {
      rafId = requestAnimationFrame(render);
    }
  }

  window.addEventListener('pointermove', (e) => {
    targetX = e.clientX / Math.max(window.innerWidth, 1);
    targetY = 1.0 - e.clientY / Math.max(window.innerHeight, 1);
  }, { passive: true });

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) startLoop();
  });

  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      isVisible = entries[0].isIntersecting;
      if (isVisible) startLoop();
    }, { threshold: 0.02 });
    io.observe(canvas);
  }

  window.JobXRibbon = {
    setFlowProgress(p) {
      flowProgress = Math.max(0, Math.min(1, Number(p) || 0));
    },
    setVariant(v) {
      variantVal = v === 'b' ? 1.0 : 0.0;
    }
  };

  startLoop();
})();
