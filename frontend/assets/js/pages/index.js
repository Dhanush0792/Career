(function(){
var $=function(s){return document.querySelector(s)},sleep=function(t){return new Promise(function(r){setTimeout(r,t)})},RM=matchMedia("(prefers-reduced-motion:reduce)").matches,B="";
addEventListener("scroll",function(){$("#hd").classList.toggle("s",scrollY>8)},{passive:true});
/* mega nav */
var M={product:[["Autofill extension","Fills supported fields on desktop","extension-landing.html"],["Resume builder","ATS-ready A4 resumes","resume-builder-info.html"],["ATS checker","Score against a job description","ats-checker.html"],["Cover letters","Role-targeted letters","cover-letter-info.html"],["Application tracker","Status and follow-ups","tracker-info.html"],["Portal coverage","Dedicated field maps","portals.html"]],
tools:[["ATS resume checker","Free real-time score","ats-checker.html"],["Resume builder","Dual-pane editor","resume-builder-info.html"],["Cover letter generator","Tone and length","cover-letter-info.html"],["Salary calculator","Benchmark and negotiate","salary-calculator.html"],["Autofill Lab","Test form field mappings","autofill-lab-info.html"],["Photo and sign resizer","For exam forms","gov-resizer.html"]],
res:[["SSC CGL guide","Application walkthrough","gov-ssc-cgl.html"],["IBPS PO guide","Application walkthrough","gov-ibps-po.html"],["Software engineer path","Career roadmap","roadmap-software-engineer.html"],["Data science path","Career roadmap","roadmap-data-scientist.html"],["Resume formatting","Why it matters","resume-importance.html"],["Career blog","Knowledge and strategy","blog.html"]]};
var FT={product:["See all products","features.html"],tools:["See all free tools","tools.html"],res:["See all guides","blog.html"]};
var mega=$("#mega"),bg=$("#mbg"),hd=$("#hd"),tm;
Object.keys(M).forEach(function(k){var d=document.createElement("div");d.className="mp";d.id="p-"+k;d.innerHTML='<div class="mg">'+M[k].map(function(l){return '<a href="'+B+l[2]+'"><b>'+l[0]+'</b><span>'+l[1]+'</span></a>'}).join("")+'</div><a class="mf2" style="display:block" href="'+B+FT[k][1]+'">'+FT[k][0]+' &#8250;</a>';bg.appendChild(d)});
var btns=[].slice.call(document.querySelectorAll("#lk button"));
function openP(b){clearTimeout(tm);var pn=$("#p-"+b.dataset.p),w=Math.min(560,innerWidth-24);pn.style.width=w+"px";var h=pn.offsetHeight,r=b.getBoundingClientRect(),x=Math.max(12,Math.min(innerWidth-w-12,r.left+r.width/2-w/2));
if(!mega.classList.contains("o")){bg.style.transition="opacity .2s";bg.style.transform="translateX("+x+"px)";bg.style.width=w+"px";bg.style.height=h+"px";void bg.offsetWidth;bg.style.transition=""}
bg.style.width=w+"px";bg.style.height=h+"px";bg.style.transform="translateX("+x+"px)";[].forEach.call(bg.children,function(c){c.classList.toggle("on",c==pn)});btns.forEach(function(q){q.setAttribute("aria-expanded",q==b)});mega.classList.add("o")}
function closeP(){tm=setTimeout(function(){mega.classList.remove("o");btns.forEach(function(q){q.setAttribute("aria-expanded","false")})},140)}
btns.forEach(function(b){b.addEventListener("mouseenter",function(){openP(b)});b.addEventListener("focus",function(){openP(b)});b.addEventListener("click",function(){openP(b)})});
hd.addEventListener("mouseleave",closeP);bg.addEventListener("mouseenter",function(){clearTimeout(tm)});addEventListener("keydown",function(e){if(e.key=="Escape"){clearTimeout(tm);mega.classList.remove("o")}});
/* marquee */
var PN=["LinkedIn","Naukri","Workday","Greenhouse","Lever","iCIMS","SmartRecruiters","Indeed","Glassdoor","Ashby","Rippling","BambooHR","Taleo","Monster","Wellfound"];PN=[...new Set(PN.concat(JXAPortalSupport.portals.map(portal=>portal.name)))];var mh=PN.map(function(p){return "<span>"+p+"</span>"}).join("");$("#mt").innerHTML=mh+mh;
/* reveal states */
var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){e.target.classList.add("in2");io.unobserve(e.target)}})},{threshold:.45});[].forEach.call(document.querySelectorAll("[data-io]"),function(n){io.observe(n)});
/* accordion */
var pns=[].slice.call(document.querySelectorAll(".pn"));pns.forEach(function(p){function on(){pns.forEach(function(q){q.classList.toggle("on",q==p)})}p.addEventListener("click",on);p.addEventListener("mouseenter",function(){if(matchMedia("(hover:hover)").matches)on()})});
/* carousel */
var cr=$("#cr");$("#nx").onclick=function(){cr.scrollBy({left:340,behavior:"smooth"})};$("#pv").onclick=function(){cr.scrollBy({left:-340,behavior:"smooth"})};

function mkCurves(svg,id,w,h,n,fx,fy){var s='<defs><linearGradient id="'+id+'" x1="0" x2="1"><stop offset="0" stop-color="#FF8A3D"/><stop offset=".55" stop-color="#F2467C"/><stop offset="1" stop-color="#7A3CFF"/></linearGradient></defs>',g="",i,y0,o,d;svg.setAttribute("viewBox","0 0 "+w+" "+h);
for(i=0;i<n;i++){y0=h*(.04+.92*i/(n-1));o=i-(n-1)/2;d="M0 "+y0+"C"+w*.34+" "+y0+","+w*.56+" "+(fy+o*16)+","+fx+" "+(fy+o*3);
s+='<path d="'+d+'" fill="none" stroke="url(#'+id+')" stroke-width="1.1" opacity="'+(.22+.3*(1-Math.abs(o)/(n/2))).toFixed(2)+'"/>';
g+='<path class="gl" pathLength="1000" d="'+d+'" stroke="url(#'+id+')" style="--d:'+(5+(i%5)*.7)+'s;--dl:-'+((i*.83)%6).toFixed(2)+'s"/>'}
svg.innerHTML=s+g}
function mkCard(host,L){host.innerHTML='<div class="pcw"><div class="pcf"><div class="pc3"><div class="pcb"></div><div class="pcs"></div><i class="mk pcm"></i><i class="chp"></i><div class="pci"><b>Aarav Sharma</b><span>Career profile, sample data</span></div><em class="pcv">JobXApply</em></div></div><div class="pcl">'+L.map(function(l){return '<a class="pcc" href="'+l[1]+'"'+(l[1].charAt(0)=="#"?"":' target="_blank" rel="noopener"')+'>'+l[0]+'</a>'}).join("")+'</div></div>';
if(RM)return;var c=host.querySelector(".pc3");host.addEventListener("pointermove",function(e){var r=host.getBoundingClientRect(),x=(e.clientX-r.left)/r.width-.5,y=(e.clientY-r.top)/r.height-.5;c.style.setProperty("--rx",(-y*18).toFixed(1)+"deg");c.style.setProperty("--ry",(x*24).toFixed(1)+"deg");c.style.setProperty("--sx",x.toFixed(2));c.style.setProperty("--bx",(x*34).toFixed(0)+"px");c.style.setProperty("--by",(y*22).toFixed(0)+"px")});
host.addEventListener("pointerleave",function(){["--rx","--ry","--sx","--bx","--by"].forEach(function(k){c.style.removeProperty(k)})})}
mkCurves($("#hsv"),"hg1",1200,460,14,900,230);mkCard($("#hcube"),[["Autofill","how-it-works.html"],["ATS check","ats-checker.html"],["Tracker","tracker.html"],["Portals","portals.html"],["Templates","resume-builder.html"],["Resizer","gov-resizer.html"],["Pricing","pricing.html"]]);
/* hero application flow */
var F=[["Full name","Aarav Sharma",0],["Email","aarav.sharma@example.com",1],["Phone","+91 98765 43210",2],["Degree","B.Tech",3],["Resume","Resume.pdf",4,1],["Expected CTC","",-1]];
var comp=$("#comp"),cw=$("#cw"),fl=$("#fl"),go=$("#go"),cur=$("#cur"),stt=$("#stt"),pb=$("#pb"),prs=[].slice.call(document.querySelectorAll(".pr")),run=0,paths=[],dots=[];
fl.innerHTML=F.map(function(f){return '<div'+(f[3]?' class="w"':'')+'><label>'+f[0]+'</label><div class="in"></div></div>'}).join("");
var ins=[].slice.call(fl.querySelectorAll(".in"));
function pos(el){var x=0,y=0;while(el&&el!=comp){x+=el.offsetLeft;y+=el.offsetTop;el=el.offsetParent}return{x:x,y:y}}
function layout(){var s=Math.min(1,cw.clientWidth/760);comp.style.transform="scale("+s+")";cw.style.height=560*s+"px";[].forEach.call(comp.querySelectorAll(".pa,.dot"),function(n){n.remove()});paths=[];dots=[];
var svg=document.createElementNS("http://www.w3.org/2000/svg","svg");svg.setAttribute("class","pa");svg.setAttribute("width",760);svg.setAttribute("height",560);comp.appendChild(svg);
F.forEach(function(f,i){if(f[2]<0)return;var r=prs[f[2]],p=pos(r),q=pos(ins[i]),x1=p.x+r.offsetWidth,y1=p.y+r.offsetHeight/2,x2=q.x,y2=q.y+19,dx=Math.max(50,(x2-x1)*.55),d="M"+x1+" "+y1+"C"+(x1+dx)+" "+y1+","+(x2-dx)+" "+y2+","+x2+" "+y2;
var pa=document.createElementNS("http://www.w3.org/2000/svg","path");pa.setAttribute("d",d);svg.appendChild(pa);var L=pa.getTotalLength();pa.style.strokeDasharray=L;pa.style.strokeDashoffset=L;paths[i]=pa;
var dt=document.createElement("i");dt.className="dot";dt.style.offsetPath='path("'+d+'")';dt.style.opacity=0;comp.appendChild(dt);dots[i]=dt})}
function reset(){ins.forEach(function(e){e.textContent="";e.className="in"});prs.forEach(function(r){r.classList.remove("hot")});paths.forEach(function(p){if(p)p.style.strokeDashoffset=p.getTotalLength()});pb.style.width="0";stt.textContent="Ready"}
async function typeIn(el,t){if(RM){el.textContent=t;return}for(var i=1;i<=t.length;i++){el.textContent=t.slice(0,i);await sleep(13)}}
async function fire(i,id){var f=F[i],e=ins[i];prs[f[2]].classList.add("hot");var p=paths[i],d=dots[i];
if(!RM&&p&&d){p.animate([{strokeDashoffset:p.getTotalLength()},{strokeDashoffset:0}],{duration:650,easing:"cubic-bezier(.2,1,.2,1)",fill:"forwards"});d.style.opacity=1;var a=d.animate([{offsetDistance:"0%"},{offsetDistance:"100%"}],{duration:780,easing:"cubic-bezier(.45,.05,.25,1)",fill:"forwards"});try{await a.finished}catch(x){}d.style.opacity=0}
if(id!=run)return;e.classList.add("f");await typeIn(e,f[1]);e.classList.remove("f");e.classList.add("d");prs[f[2]].classList.remove("hot");if(p)p.style.strokeDashoffset=0}
async function play(){var id=++run;go.disabled=true;reset();var t=pos(go),tx=t.x+go.offsetWidth*.62,ty=t.y+go.offsetHeight*.55;
if(!RM){cur.style.opacity=1;var a=cur.animate([{transform:"translate("+(tx-170)+"px,"+(ty+110)+"px)"},{transform:"translate("+tx+"px,"+ty+"px)"}],{duration:1000,easing:"cubic-bezier(.2,.8,.2,1)",fill:"forwards"});try{await a.finished}catch(x){}go.classList.add("p2");await sleep(150);go.classList.remove("p2")}
stt.textContent="Matching fields";await sleep(RM?0:450);if(id!=run)return;stt.textContent="Filling";var jobs=[];
for(var i=0;i<F.length;i++){if(F[i][2]<0)continue;jobs.push(fire(i,id));pb.style.width=(i+1)/F.length*85+"%";await sleep(RM?0:360)}
await Promise.all(jobs);if(id!=run)return;var rv=ins[5];rv.textContent="Needs your answer";rv.classList.add("r");pb.style.width="100%";stt.textContent="5 filled, 1 needs review";
if(!RM)cur.animate([{opacity:1},{opacity:0}],{duration:400,delay:300,fill:"forwards"});go.textContent="Run again";go.disabled=false}
go.addEventListener("click",play);addEventListener("resize",layout);layout();document.fonts&&document.fonts.ready.then(layout);
var started=false;new IntersectionObserver(function(e,o){if(e[0].isIntersecting&&!started){started=true;setTimeout(play,1200);o.disconnect()}},{threshold:.3}).observe(comp);
/* ribbon mesh */
var cv=$("#gl"),gl=cv.getContext("webgl",{antialias:false,alpha:false});
if(gl){try{
var vs="attribute vec2 p;uniform float t,a;varying vec3 c;varying float s;varying vec2 fv;float h(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}float n(vec2 q){vec2 i=floor(q),f=fract(q);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+vec2(1.,1.)),f.x),f.y);}"+
"vec3 ramp(float x){vec3 c0=vec3(.99,.92,.84),c1=vec3(1.,.54,.24),c2=vec3(.95,.27,.49),c3=vec3(.48,.24,1.),c4=vec3(.39,.36,1.);x=clamp(x,0.,1.)*4.;if(x<1.)return mix(c0,c1,x);if(x<2.)return mix(c1,c2,x-1.);if(x<3.)return mix(c2,c3,x-2.);return mix(c3,c4,x-3.);}"+
"void main(){vec2 u=p*.5+.5;vec2 q=vec2(u.x*a,u.y);float tt=t*.06;float n1=n(q*vec2(1.1,1.7)+vec2(tt,-tt*.7));vec2 w=q*vec2(2.3,3.1)+vec2(-tt*1.3,tt)+n1*2.;float n2=n(w);float e=n(w+vec2(.03,.0));float z=n1*.65+n2*.35;vec2 pos=p;pos.y+=(z-.5)*.55;pos.x+=(n2-.5)*.14;s=(e-n2)*16.;fv=vec2(u.x*a,u.y+(z-.5)*.9);c=ramp(u.x*.7+z*.5-.12);gl_Position=vec4(pos,0.,1.);}",
fs="precision mediump float;varying vec3 c;varying float s;varying vec2 fv;float g(vec2 q){return fract(sin(dot(q,vec2(12.9898,78.233)))*43758.5453);}void main(){float r=fract(sin(floor(fv.y*260.)*12.9898)*43758.5453);vec3 col=c*(1.+clamp(s,-.5,.5)*.6)*(.9+.2*r);col+=(g(gl_FragCoord.xy)-.5)*.025;gl_FragColor=vec4(col,1.);}";
function sh(t,s){var x=gl.createShader(t);gl.shaderSource(x,s);gl.compileShader(x);if(!gl.getShaderParameter(x,gl.COMPILE_STATUS))throw 0;return x}
var pg=gl.createProgram();gl.attachShader(pg,sh(gl.VERTEX_SHADER,vs));gl.attachShader(pg,sh(gl.FRAGMENT_SHADER,fs));gl.linkProgram(pg);gl.useProgram(pg);
var C=110,R=56,V=[],I=[];for(var y=0;y<=R;y++)for(var x=0;x<=C;x++)V.push(-1.35+2.7*x/C,-1.35+2.7*y/R);
for(var y2=0;y2<R;y2++)for(var x2=0;x2<C;x2++){var i0=y2*(C+1)+x2;I.push(i0,i0+1,i0+C+1,i0+1,i0+C+2,i0+C+1)}
var vb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,vb);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(V),gl.STATIC_DRAW);var pl=gl.getAttribLocation(pg,"p");gl.enableVertexAttribArray(pl);gl.vertexAttribPointer(pl,2,gl.FLOAT,false,0,0);
var ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(I),gl.STATIC_DRAW);
var U=function(n){return gl.getUniformLocation(pg,n)},uT=U("t"),uA=U("a"),vis=true,last=0,low=(navigator.hardwareConcurrency||8)<=4||(navigator.connection&&navigator.connection.saveData);
function rs(){var s=low?.4:.55;cv.width=Math.round(cv.clientWidth*s);cv.height=Math.round(cv.clientHeight*s);gl.viewport(0,0,cv.width,cv.height);gl.uniform1f(uA,cv.clientWidth/cv.clientHeight)}
function draw(t){gl.uniform1f(uT,t);gl.drawElements(gl.TRIANGLES,I.length,gl.UNSIGNED_SHORT,0)}
rs();addEventListener("resize",function(){rs();if(RM)draw(8)});
if(RM)draw(8);else{new IntersectionObserver(function(e){vis=e[0].isIntersecting}).observe($("#rib"));(function fr(now){requestAnimationFrame(fr);if(!vis||document.hidden)return;if(low&&now-last<33)return;last=now;draw(now/1000+8)})(0)}
}catch(e){cv.style.display="none"}}else cv.style.display="none";
})();
