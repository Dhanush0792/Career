addEventListener("scroll",function(){document.getElementById("hd").classList.toggle("s",scrollY>8)},{passive:true});

  var $=function(s){return document.querySelector(s)},f=null,dz=$("#dz"),kb=function(n){return(n/1024).toFixed(n<10240?1:0)+" KB"},MAX_RESIZER_BYTES=20*1024*1024;
  function isValidImageHeader(buf){
    if(!buf||buf.byteLength<3)return false;
    var b=new Uint8Array(buf);
    if(b.length>=4&&b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47)return true;
    if(b.length>=3&&b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF)return true;
    if(b.length>=12&&b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50)return true;
    return false;
  }
  async function go(){if(!f)return;var bm=await createImageBitmap(f),w=+$("#rw").value||0,h=+$("#rh").value||0;if(w&&!h)h=Math.round(bm.height*w/bm.width);else if(h&&!w)w=Math.round(bm.width*h/bm.height);else if(!w){w=bm.width;h=bm.height}
  var cv=document.createElement("canvas");cv.width=w;cv.height=h;var x=cv.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,w,h);x.drawImage(bm,0,0,w,h);var lim=($("#rk").value||0)*1024,tb=function(q){return new Promise(function(r){cv.toBlob(r,"image/jpeg",q)})},best=await tb(.95);
  if(lim&&best.size>lim){var lo=.05,hi=.95,ok=null;for(var i=0;i<8;i++){var m=(lo+hi)/2,bl=await tb(m);if(bl.size<=lim){ok=bl;lo=m}else hi=m}best=ok}
  if(!best){$("#bc").textContent="Cannot reach that size at "+w+" x "+h+". Reduce the dimensions.";$("#b").hidden=true;$("#dl").hidden=true;return}
  var u=URL.createObjectURL(best);$("#b").src=u;$("#b").hidden=false;$("#bc").textContent=w+" x "+h+" px, "+kb(best.size);$("#dl").href=u;$("#dl").hidden=false}
  async function load(file){
    if(!file)return;
    if(!file.size||file.size>MAX_RESIZER_BYTES){$("#bc").textContent="Choose a PNG, JPEG, or WebP image up to 20 MB.";$("#b").hidden=true;$("#dl").hidden=true;return}
    if(file.type&&!/^image\/(?:png|jpeg|webp)$/i.test(file.type)){$("#bc").textContent="Unsupported file type. Upload a PNG, JPEG, or WebP image.";$("#b").hidden=true;$("#dl").hidden=true;return}
    try{
      var header=await file.slice(0,16).arrayBuffer();
      if(!isValidImageHeader(header)){$("#bc").textContent="Invalid image signature. Upload a valid PNG, JPEG, or WebP image.";$("#b").hidden=true;$("#dl").hidden=true;return}
    }catch(_){
      $("#bc").textContent="Could not read image header.";return;
    }
    f=file;$("#a").src=URL.createObjectURL(file);$("#a").hidden=false;$("#ac").textContent="Original, "+kb(file.size);go();
  }
  $("#fi").onchange=function(e){load(e.target.files[0])};["dragover","dragenter"].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.add("ov")})});["dragleave","drop"].forEach(function(n){dz.addEventListener(n,function(e){e.preventDefault();dz.classList.remove("ov")})});dz.addEventListener("drop",function(e){load(e.dataTransfer.files[0])});dz.addEventListener("keydown",function(e){if(e.key=="Enter")$("#fi").click()});
  ["rw","rh","rk"].forEach(function(id){$("#"+id).oninput=function(){clearTimeout(go.t);go.t=setTimeout(go,250)}});
