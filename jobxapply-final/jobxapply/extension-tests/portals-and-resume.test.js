const {JSDOM}=require('jsdom'),fs=require('fs'),R=require('path').join(__dirname,'..','extension')+'/';
const resume={name:'Aarav_Sharma_Resume.pdf',type:'application/pdf',size:11,data:Buffer.from('hello world').toString('base64')};
const profile={fullName:'Aarav Sharma',email:'aarav.sharma@example.com',phone:'+91 98765 43210',location:'Bengaluru, India',education:'B.Tech',linkedin:'https://linkedin.com/in/aarav'};
function page(url,html){const d=new JSDOM(html,{runScripts:'outside-only',url}),w=d.window;w.CSS={escape:s=>s};
 w.Element.prototype.getBoundingClientRect=function(){const z=this.type==='file'?0:10;return{width:z,height:z,top:0,left:0,right:z,bottom:z}};
 w.DataTransfer=function(){const f=[];this.items={add:x=>f.push(x)};Object.defineProperty(this,'files',{get:()=>f})};
 Object.defineProperty(w.HTMLInputElement.prototype,'files',{configurable:true,get(){return this._f||[]},set(v){this._f=v}});
 for(const f of ['content/matcher.js','content/portals.js','content/content.js'])w.eval(fs.readFileSync(R+f,'utf8'));return w}
let fail=0;const ok=(n,c)=>{console.log(c?'PASS':'FAIL',n);if(!c)fail++};
// 1 generic form with resume
let w=page('https://careers.example.com/apply','<form><label>Applicant name <input name="a"></label><label>Attach resume <input type="file"></label><label>Cover letter <input type="file"></label><label>Expected CTC <input></label></form>');
let rows=w.JX.fill(profile,resume);rows.forEach(r=>console.log(' ',r.status.padEnd(7),r.label,'|',r.note));
const ins=w.document.querySelectorAll('input');
ok('generic: name',ins[0].value==='Aarav Sharma');ok('generic: resume file set (hidden input)',ins[1].files.length===1&&ins[1].files[0].name===resume.name&&ins[1].files[0].size===11);
ok('generic: cover letter left alone',!(ins[2].files&&ins[2].files.length));ok('generic: scan marks resume ready',w.JX.scan(true).some(r=>r.key==='resume'&&r.status==='fill'));
ok('generic: scan without resume = review',w.JX.scan(false).some(r=>r.key==='resume'&&r.status==='review'));
w=page('https://careers.example.com/apply','<form><label>Resume <input type="file"></label></form>');
ok('no saved resume -> review',w.JX.fill(profile,null)[0].status==='review');
w=page('https://careers.example.com/apply','<form><input type="file" id="a"><input type="file" id="b"></form>');
rows=w.JX.fill(profile,resume);ok('two unlabeled file inputs: only one gets the resume',rows.filter(r=>r.status==='filled').length===1);
// 2 greenhouse
w=page('https://job-boards.greenhouse.io/acme/jobs/1','<form><input id="first_name"><input id="last_name"><input id="email" type="text"><input id="phone"><input id="candidate-location"><input id="resume" type="file"><input id="cover_letter" type="file"></form>');
rows=w.JX.fill(profile,resume);const g=id=>w.document.getElementById(id);
ok('greenhouse: first/last',g('first_name').value==='Aarav'&&g('last_name').value==='Sharma');ok('greenhouse: email/phone',g('email').value===profile.email&&g('phone').value===profile.phone);
ok('greenhouse: location',g('candidate-location').value==='Bengaluru, India');ok('greenhouse: resume set, cover letter review',g('resume').files.length===1&&!(g('cover_letter').files&&g('cover_letter').files.length)&&rows.find(r=>r.status==='review'));
ok('greenhouse: method is portal map',rows[0].method==='portal map');
// 3 workday
w=page('https://acme.wd1.myworkdayjobs.com/en-US/careers/apply','<form><input data-automation-id="legalNameSection_firstName"><input data-automation-id="legalNameSection_lastName"><input data-automation-id="email"><input data-automation-id="phone-number"><input data-automation-id="addressSection_city"><input type="file" data-automation-id="file-upload-input-ref"><input data-automation-id="linkedinQuestion"></form>');
rows=w.JX.fill(profile,resume);const q=a=>w.document.querySelector('[data-automation-id="'+a+'"]');
ok('workday: names',q('legalNameSection_firstName').value==='Aarav'&&q('legalNameSection_lastName').value==='Sharma');ok('workday: email/phone/city',q('email').value===profile.email&&q('phone-number').value===profile.phone&&q('addressSection_city').value==='Bengaluru, India');
ok('workday: resume + linkedin',q('file-upload-input-ref').files.length===1&&q('linkedinQuestion').value===profile.linkedin);
console.log(fail?fail+' FAILED':'ALL PASSED');process.exit(fail?1:0)
