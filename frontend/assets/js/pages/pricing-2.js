addEventListener("scroll",function(){document.getElementById("hd").classList.toggle("s",scrollY>8)},{passive:true});

  var es=document.getElementById("es"),eo=document.getElementById("eo"),ev=document.getElementById("ev");
  function upd(){eo.textContent=es.value;ev.textContent=+es.value<=10?"Free covers this: 10 ATS matches a month (and unlimited autofill) are included.":"Above 10 ATS matches a month, Pro gives unlimited ATS matches and document exports for ₹199 per 30 days.";}
  es.oninput=upd;upd();
