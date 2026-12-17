function sanitizeAuthRedirectTarget(rawTarget) {
  const trimmed = String(rawTarget || '').trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('//') || trimmed.includes('\\') || /[\r\n\x00-\x1f]/.test(trimmed)) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return '';
  try {
    const parsed = new URL(trimmed, window.location.origin);
    if (parsed.origin === window.location.origin && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
      return parsed.pathname + parsed.search + parsed.hash;
    }
  } catch (_) {}
  return '';
}

// Redirect already-authenticated users cleanly
(function() {
  const params = new URLSearchParams(window.location.search);
  const reason = params.get('reason');
  const token = localStorage.getItem('jxa_token');
  const refreshToken = localStorage.getItem('jxa_refresh_token');
  if ((token || refreshToken) && !reason) {
    try {
      const now = Date.now();
      const lastActive = Number(localStorage.getItem('jxa_last_active') || 0);
      const INACTIVITY_MS = 5 * 24 * 60 * 60 * 1000;
      if (!lastActive || (now - lastActive < INACTIVITY_MS)) {
        let isUsable = false;
        if (token) {
          const base64Url = token.split('.')[1];
          if (base64Url) {
            const payload = JSON.parse(decodeURIComponent(atob(base64Url.replace(/-/g, '+').replace(/_/g, '/')).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')));
            if (!payload.exp || payload.exp * 1000 > now) isUsable = true;
          }
        }
        if (isUsable || refreshToken) {
          const safeRedir = sanitizeAuthRedirectTarget(params.get('redirect') || params.get('next') || '');
          window.location.replace(safeRedir || 'dashboard.html');
          return;
        }
      }
    } catch(e) {}
  }
})();

const SUPABASE_URL = "https://fbyjrfrejgzcpqtdwudu.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZieWpyZnJlamd6Y3BxdGR3dWR1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODY3ODk0NTIsImV4cCI6MjEwMjM2NTQ1Mn0.L_21DGKOHU4HQ05IY9MqvDwklh2knTkjMObHmDIB0Ic";
let supabaseClient = null;

const btnGoogle = document.getElementById('btn-google');
const statusBadge = document.getElementById('status-badge');
const statusMsg = document.getElementById('status-msg');

function showStatus(msg) {
  if (statusBadge && statusMsg) {
    statusMsg.textContent = msg;
    statusBadge.style.display = 'flex';
  }
}

try {
  if (typeof supabase !== 'undefined') {
    supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
} catch(e) {
  console.error('Supabase init error:', e);
}

function handleGoogleLogin() {
  if (!supabaseClient) {
    alert('Google authentication service is initializing. Please try again in 2 seconds.');
    return;
  }
  btnGoogle.disabled = true;
  showStatus('Opening Google Account Chooser...');

  const currentParams = new URLSearchParams(window.location.search);
  const source = currentParams.get('source') || currentParams.get('origin') || '';
  const nextTarget = sanitizeAuthRedirectTarget(currentParams.get('next') || currentParams.get('redirect') || '');
  const planIntent = currentParams.get('plan') || '';
  if (planIntent) sessionStorage.setItem('jxa_auth_plan', planIntent);
  if (window.JobXApplyAnalytics) window.JobXApplyAnalytics.sendBackendEvent('registration_started', { plan: planIntent || 'free' });
  if (nextTarget) {
    sessionStorage.setItem('jxa_auth_next', nextTarget);
  } else if (currentParams.has('next') || currentParams.has('redirect')) {
    sessionStorage.removeItem('jxa_auth_next');
  }

  let queryPairs = [];
  if (source) queryPairs.push(`source=${encodeURIComponent(source)}`);
  if (nextTarget) queryPairs.push(`next=${encodeURIComponent(nextTarget)}`);
  if (planIntent) queryPairs.push(`plan=${encodeURIComponent(planIntent)}`);
  const callbackUrl = window.location.origin + '/auth-callback.html' + (queryPairs.length ? `?${queryPairs.join('&')}` : '');

  supabaseClient.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: callbackUrl,
      queryParams: { prompt: 'select_account' }
    }
  }).then(({ data, error }) => {
    if (error) {
      btnGoogle.disabled = false;
      if (statusBadge) statusBadge.style.display = 'none';
      alert('Sign-In Error: ' + error.message);
      return;
    }
    if (data?.url) window.location.assign(data.url);
  }).catch((err) => {
    btnGoogle.disabled = false;
    if (statusBadge) statusBadge.style.display = 'none';
    alert('Network error: ' + err.message);
  });
}

const urlParams = new URLSearchParams(window.location.search);
const logoutReason = urlParams.get('reason');
if (logoutReason && logoutReason !== 'unauthenticated') {
  const box = document.getElementById('session-notice');
  const title = document.getElementById('notice-title');
  const desc = document.getElementById('notice-desc');
  if (logoutReason === 'inactivity') {
    box.style.borderColor = '#FCD34D'; box.style.background = '#FFFBEB';
    title.style.color = '#B45309'; title.textContent = 'Session Inactive';
    desc.textContent = 'You were signed out after 5 days of inactivity. Please sign in again to continue.';
    box.style.display = 'block';
  } else if (logoutReason === 'expired') {
    box.style.borderColor = '#FCA5A5'; box.style.background = '#FEF2F2';
    title.style.color = '#B91C1C'; title.textContent = 'Session Expired';
    desc.textContent = 'Your session has expired. Please sign in again to continue.';
    box.style.display = 'block';
  } else if (logoutReason === 'logged_out') {
    box.style.borderColor = '#86EFAC'; box.style.background = '#F0FDF4';
    title.style.color = '#15803D'; title.textContent = 'Signed Out';
    desc.textContent = 'You have successfully signed out.';
    box.style.display = 'block';
  } else if (logoutReason === 'ats_fix') {
    box.style.borderColor = '#C7D2FE'; box.style.background = '#EEF2FF';
    title.style.color = '#4338CA'; title.textContent = 'ATS Resume Ready for Optimization';
    desc.textContent = 'Sign in free to auto-populate your parsed resume in Resume Studio and download your PDF.';
    box.style.display = 'block';
  }
}

// Claude Canvas Tunnel Artwork
(function(){
  var $=function(s){return document.querySelector(s)},RM=matchMedia("(prefers-reduced-motion:reduce)").matches;
  var art=$("#art"),cv=$("#cv");
  if(!art||!cv) return;
  var x=cv.getContext("2d"),W=0,H=0,vx=0,vy=0,px=.5,py=.5,hp=false,vis=true,last=performance.now(),N=26,SPEED=.065,roll=0,L=[];
  function seed(d){return{d:d,ox:(Math.random()-.5)*110,oy:(Math.random()-.5)*80,rot:(Math.random()-.5)*.55,f:[Math.random()<.85,Math.random()<.65,Math.random()<.5,Math.random()<.35],w:[.5+Math.random()*.4,.4+Math.random()*.5,.5+Math.random()*.4,.3+Math.random()*.5]}}
  for(var i=0;i<N;i++)L.push(seed(i/N));
  function rs(){var dpr=Math.min(devicePixelRatio||1,2);W=cv.clientWidth;H=cv.clientHeight;cv.width=W*dpr;cv.height=H*dpr;x.setTransform(dpr,0,0,dpr,0,0);vx=W/2;vy=H*.46;if(RM)draw(0)}
  function rr(a,b,w,h,r){x.beginPath();x.moveTo(a+r,b);x.arcTo(a+w,b,a+w,b+h,r);x.arcTo(a+w,b+h,a,b+h,r);x.arcTo(a,b+h,a,b,r);x.arcTo(a,b,a+w,b,r);x.closePath()}
  function draw(t){x.clearRect(0,0,W,H);
    var g=x.createRadialGradient(vx,vy,0,vx,vy,H*.55);g.addColorStop(0,"rgba(255,250,240,.75)");g.addColorStop(.35,"rgba(255,226,190,.28)");g.addColorStop(1,"rgba(255,226,190,0)");x.fillStyle=g;x.fillRect(0,0,W,H);
    var p=(t%3.4)/3.4;x.strokeStyle="rgba(255,250,242,"+((1-p)*.4).toFixed(3)+")";x.lineWidth=1.2;x.beginPath();x.arc(vx,vy,p*H*.34+6,0,6.2832);x.stroke();
    L.slice().sort(function(a,b){return b.d-a.d}).forEach(function(l){var s=1/(l.d*3.2+.22),a=Math.min(1,(1-l.d)*3.2)*Math.min(1,l.d/.12);if(a<=.01)return;
      var w=300,h=380,lw=Math.min(2.2,Math.max(.8,1.4*Math.sqrt(s)))/s;
      x.save();x.translate(vx+l.ox*s*.25,vy+l.oy*s*.25);x.rotate((l.rot+roll)*(1-l.d));x.scale(s,s);x.lineWidth=lw;
      x.strokeStyle="rgba(255,250,242,"+(a*.85).toFixed(3)+")";x.fillStyle="rgba(255,255,255,"+(a*.07).toFixed(3)+")";rr(-w/2,-h/2,w,h,16);x.fill();x.stroke();
      x.fillStyle="rgba(255,250,242,"+(a*.5).toFixed(3)+")";rr(-w/2+22,-h/2+24,w*.4,10,5);x.fill();
      for(var k=0;k<4;k++){var y=-h/2+64+k*72;x.fillStyle="rgba(255,250,242,"+(a*.35).toFixed(3)+")";rr(-w/2+22,y,w*.22,7,3.5);x.fill();
        x.strokeStyle="rgba(255,250,242,"+(a*.75).toFixed(3)+")";rr(-w/2+22,y+16,w-44,34,9);x.stroke();
        if(l.f[k]){x.fillStyle="rgba(255,250,242,"+(a*.6).toFixed(3)+")";rr(-w/2+34,y+29,(w-100)*l.w[k],8,4);x.fill();
          if(l.d<.55){x.fillStyle="rgba(255,255,255,"+(a*.95).toFixed(3)+")";x.beginPath();x.arc(w/2-38,y+33,8,0,6.2832);x.fill();x.strokeStyle="rgba(242,103,42,"+a.toFixed(3)+")";x.lineWidth=1.8/s;x.beginPath();x.moveTo(w/2-42,y+33);x.lineTo(w/2-39,y+36);x.lineTo(w/2-33,y+30);x.stroke();x.lineWidth=lw}}}
      x.restore()});
    var c=x.createRadialGradient(vx,vy,0,vx,vy,34);c.addColorStop(0,"rgba(255,255,255,.95)");c.addColorStop(1,"rgba(255,255,255,0)");x.fillStyle=c;x.beginPath();x.arc(vx,vy,34,0,6.2832);x.fill()}
  function frame(now){requestAnimationFrame(frame);if(!vis||document.hidden){last=now;return}var dt=Math.min(.05,(now-last)/1000);last=now;var t=now/1000;
    var tx=hp?px:.5+Math.sin(t*.25)*.1,ty=hp?py:.5+Math.cos(t*.2)*.08;vx+=(W/2+(tx-.5)*W*.3-vx)*.06;vy+=(H*.46+(ty-.5)*H*.22-vy)*.06;roll+=((tx-.5)*.6-roll)*.05;
    L.forEach(function(l){l.d-=SPEED*dt;if(l.d<=.015){var n=seed(1);Object.assign(l,n)}});draw(t)}
  rs();addEventListener("resize",rs);
  art.addEventListener("pointermove",function(e){var r=art.getBoundingClientRect();px=(e.clientX-r.left)/r.width;py=(e.clientY-r.top)/r.height;hp=true});art.addEventListener("pointerleave",function(){hp=false});
  new IntersectionObserver(function(e){vis=e[0].isIntersecting}).observe(art);
  if(RM)draw(0);else requestAnimationFrame(frame);
})();

document.addEventListener("DOMContentLoaded", function () {
  var logo = document.getElementById("auth-logo-link");
  if (logo) logo.addEventListener("click", function (e) { e.preventDefault(); window.location.replace("index.html"); });
  var btn = document.getElementById("btn-google");
  if (btn) btn.addEventListener("click", handleGoogleLogin);
});
