const {JSDOM}=require('jsdom'),fs=require('fs'),R=require('path').join(__dirname,'..','extension')+'/';
const html=`<form>
<label>Applicant name <input name="applicant"></label>
<label for="em">Where can we reach you?</label><input id="em" type="email">
<label>Mobile <input type="tel"></label>
<label>Highest degree <select><option value="">Choose</option><option>B.Tech</option><option>M.Tech</option></select></label>
<label>What do you work with most? <input></label>
<label>Attach resume <input type="file"></label>
<label>Expected CTC <input></label>
<label>Why do you want to join us? <textarea></textarea></label>
<label>Current role <input value="Already typed"></label>
</form>`;
const dom=new JSDOM(html,{runScripts:'outside-only',url:'https://careers.example.com/apply'});
const w=dom.window;w.CSS={escape:s=>s};
w.Element.prototype.getBoundingClientRect=function(){return{width:10,height:10,top:0,left:0,right:10,bottom:10}};
for(const f of ['content/matcher.js','content/portals.js','content/content.js'])w.eval(fs.readFileSync(R+f,'utf8'));
const profile={fullName:'Aarav Sharma',email:'aarav.sharma@example.com',phone:'+91 98765 43210',education:'B.Tech',skills:'Node.js, PostgreSQL',role:'Software Engineer'};
const scan=w.JX.scan();console.log('SCAN',scan.map(r=>r.label+' => '+r.status).join('\n'));
const rows=w.JX.fill(profile);console.log('\nFILL');rows.forEach(r=>console.log(r.status.padEnd(7),r.label,'|',r.key||'-',r.note?'('+r.note+')':''));
const d=w.document,v=s=>d.querySelector(s).value;
const checks=[['name',v('[name=applicant]')==='Aarav Sharma'],['email',v('#em')===profile.email],['phone',v('[type=tel]')===profile.phone],['degree select',v('select')==='B.Tech'],['prefilled kept',d.querySelectorAll('input')[6]&&[...d.querySelectorAll('input')].some(i=>i.value==='Already typed')],['ctc blank',v('label:nth-of-type(7) input')===''],['textarea blank',v('textarea')==='']];
checks.forEach(c=>console.log(c[1]?'PASS':'FAIL',c[0]));
process.exit(checks.every(c=>c[1])?0:1);
