addEventListener("scroll",function(){document.getElementById("hd").classList.toggle("s",scrollY>8)},{passive:true});

  var st=[].slice.call(document.querySelectorAll(".st")),vs=[].slice.call(document.querySelectorAll(".vs"));
  var io=new IntersectionObserver(function(es){es.forEach(function(e){if(e.isIntersecting){var n=+e.target.dataset.s;st.forEach(function(x,i){x.classList.toggle("on",i==n)});vs.forEach(function(x,i){x.classList.toggle("on",i==n)})}})},{rootMargin:"-45% 0px -45% 0px"});
  st.forEach(function(n){io.observe(n)});
