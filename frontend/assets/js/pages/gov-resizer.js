addEventListener("scroll",function(){document.getElementById("hd").classList.toggle("s",scrollY>8)},{passive:true});

  var $=function(s){return document.querySelector(s)},f=null,dz=$("#dz"),kb=function(n){return(n/1024).toFixed(n<10240?1:0)+" KB"};
  async function go(){if(!f)return;var bm=await createImageBitmap(f),w=+$("#rw").value||0,h=+$("#rh").value||0;if(w&&!h)h=Math.round(bm.height*w/bm.width);else if(h&&!w)w=Math.round(bm.width*h/bm.height);else if(!w){w=bm.width;h=bm.height}
  var cv=document.createElement("canvas");cv.width=w;cv.height=h;var x=cv.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(bm,0,0,w,h);var lim=($("#rk").value||0)*1024,tb=function(q){return new Promise(function(r){cv.toBlob(r,"image/jpeg",q)})},best=await tb(.95);
  if(lim&&best.size>lim){var lo=.05,hi=.95,ok=null;for(var i=0;i<8;i++){var m=(lo+hi)/2,bl=await tb(m);if(bl.size<=lim){ok=bl;lo=m}else hi=m}best=ok}
  if(!best){$("#bc").textContent="Cannot reach that size at "+w+" x "+h+". Reduce the dimensions.";$("#b").hidden=true;$("#dl").hidden=true;return}
  var u=URL.createObjectURL(best);$("#b").src=u;$("#b").hidden=false;$("#bc").textContent=w+" x "+h+" px, "+kb(best.size);$("#dl").href=u;$("#dl").hidden=false}
  function load(file){if(!file)return;f=file;$("#a").src=URL.createObjectURL(file);$("#a").hidden=false;$("#ac").textContent="Original, "+kb(file.size);go()}
  $("#fi").onchange=function(e){load(e.target.files[0])};["dragover","dragenter"].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.add("ov")})});["dragleave","drop"].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.remove("ov")})});dz.addEventListener("drop",function(e){load(e.dataTransfer.files[0])});dz.addEventListener("keydown",function(e){if(e.key=="Enter")$("#fi").click()});
  ["rw","rh","rk"].forEach(function(id){$("#"+id).oninput=function(){clearTimeout(go.t);go.t=setTimeout(go,250)}});
