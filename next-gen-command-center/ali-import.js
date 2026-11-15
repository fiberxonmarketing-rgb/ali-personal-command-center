(() => {
"use strict";
const API = window.NorthstarPlanning;
if (!API || !document.getElementById("page-data")) return;
const $ = id => document.getElementById(id);
const arr = x => Array.isArray(x) ? x : [];
const obj = x => x && typeof x === "object" && !Array.isArray(x) ? x : {};
const str = x => String(x == null ? "" : x).trim();
const num = x => { const n=Number(x); return Number.isFinite(n)&&n>0?n:0; };
const date = x => /^\d{4}-\d{2}-\d{2}$/.test(str(x)) ? str(x) : "";
const uid = (p,x,i) => p+"_"+(str(x)||String(i+1)).toLowerCase().replace(/[^a-z0-9_-]+/g,"_").slice(0,30)+"_"+Math.random().toString(36).slice(2,7);
const validTime = x => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(str(x));
const fingerprint = x => { const s=JSON.stringify(x); let h=2166136261; for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);} return (h>>>0).toString(16)+"-"+s.length; };
function defaultFlags(s) {
 const m=obj(s.money), exp=arr(m.expenses), rec=arr(m.receivables);
 const f={money:Number(m.income)===45000&&exp.length===2&&exp.some(x=>x.title==="VU admission"&&Number(x.amount)===11600)&&exp.some(x=>x.title==="Sister’s marriage support"&&Number(x.amount)===30000)&&rec.length===3&&rec.every(x=>["h","f","s"].includes(String(x.id))&&Number(x.amount)===5000)};
 const waiting=[["Huvard / Hudvard","PKR 5,000 project payment"],["FRPMC","PKR 5,000 overtime clearance"],["Salman","PKR 5,000 loan recovery"]];
 f.waiting=arr(s.waiting).length===3&&waiting.every(([p,e])=>arr(s.waiting).some(x=>x.person===p&&x.expected===e&&x.nextFollowup==="2026-10-07"));
 const sch=["unsw","open","fef","csc","oxford","stip"];
 f.scholarships=arr(s.scholarships).length===6&&arr(s.scholarships).every(x=>sch.includes(String(x.id)));
 const lessons=arr(obj(s.learning).lessons);
 f.learning=lessons.length===16&&lessons.every((x,i)=>x.id==="QA-"+String(i+1).padStart(2,"0")&&x.title==="Lesson "+(i+1)&&x.status===(i===0?"in_progress":"locked")&&!x.dateCompleted);
 const steps=arr(obj(s.growth).steps);
 f.growth=obj(s.growth).title==="Personal Branding + Home Services"&&steps.length===3&&steps.map(x=>x.text).join("|")==="Define positioning|Build 3 portfolio case studies|Publish one piece of content weekly"&&steps.every(x=>!x.done);
 const starterTimetable=[
  ["03:00","03:30","Wake up + refresh"],["03:30","04:00","Tahajjud + morning preparation"],["04:00","06:30","Deep Work — today’s highest priority"],
  ["06:30","07:00","Fajr + breakfast + bath"],["07:00","07:30","Qur’an / Tafseer audio"],["07:30","08:00","Daily Quran & Arabic QA lesson / revision"],
  ["08:00","12:30","Office work"],["12:30","13:00","Zuhr + lunch"],["13:00","15:30","Office work"],
  ["15:30","16:15","Travel home"],["16:15","18:00","House tasks + rest + Asr"],["18:15","19:00","Maghrib + exercise"],
  ["19:00","21:00","Current priority / Huvard / career docs / growth project"],["21:00","03:00","Sleep"]
 ];
 const savedTimetable=arr(s.timetable);
 f.timetable=savedTimetable.length===starterTimetable.length&&savedTimetable.every((x,i)=>str(x.start)===starterTimetable[i][0]&&str(x.end)===starterTimetable[i][1]&&str(x.label)===starterTimetable[i][2]);
 return f;
}
function build(s,replaceTimetable,includeDefaults,includeTimetable) {
 if(!s||typeof s!=="object"||Array.isArray(s)||!["localTasks","timetable","dailyLog","money","waiting","scholarships","career","learning","growth","archive"].some(k=>Object.prototype.hasOwnProperty.call(s,k))) throw Error("This JSON does not look like ALI workspace data.");
 const flags=defaultFlags(s),skip=k=>flags[k]&&(k==="timetable"?!includeTimetable:!includeDefaults);
 const tasks=[],transactions=[],jobs=[],scholarships=[],courses=[],projects=[],followUps=[],systemLogs=[],timetable=[],timetableLog={};
 arr(s.localTasks).forEach((x,i)=>{const title=str(x.text||x.title);if(title)tasks.push({id:uid("ali_task",x.id,i),title,category:"Quick Win",priority:str(x.priority).toLowerCase()==="high"?"High":str(x.priority).toLowerCase()==="low"?"Low":"Normal",nextAction:"Imported from ALI local tasks",done:!!x.done,source:"ALI"});});
 const m=obj(s.money);
 if(!skip("money")){
  const income=num(m.income); if(income)transactions.push({id:uid("ali_tx","income_total",0),title:"ALI historical income total (aggregate)",type:"Income",amount:income,status:"Received",payment:"Completed",category:"Other",date:"",notes:"Legacy ALI stored one aggregate income figure; no itemised income entries were available.",source:"ALI"});
  arr(m.expenses).forEach((x,i)=>{const amount=num(x.amount);if(amount)transactions.push({id:uid("ali_tx",x.id||"expense_"+i,i),title:str(x.title)||"ALI expense",type:"Expense",amount,status:"Paid",payment:"Completed",category:"Other",date:date(x.date),notes:str(x.notes)||"Imported from ALI Money Control.",source:"ALI"});});
  arr(m.receivables).forEach((x,i)=>{const amount=num(x.amount);if(amount)transactions.push({id:uid("ali_tx",x.id||"receivable_"+i,i),title:str(x.reason)||("Receivable from "+(str(x.person)||"Unknown contact")),type:"Income",amount,status:str(x.status).toLowerCase()==="received"?"Received":"Pending",payment:str(x.status).toLowerCase()==="received"?"Completed":"Owed to me",category:"Other",date:date(x.date),recipient:str(x.person),notes:"Imported from ALI receivables.",source:"ALI"});});
  arr(m.payables).forEach((x,i)=>{const amount=num(x.amount);if(amount)transactions.push({id:uid("ali_tx",x.id||"payable_"+i,i),title:str(x.reason)||("Payable to "+(str(x.person)||"Unknown contact")),type:"Expense",amount,status:str(x.status).toLowerCase()==="paid"?"Paid":"Pending",payment:str(x.status).toLowerCase()==="paid"?"Completed":"Owed by me",category:"Other",date:date(x.date),recipient:str(x.person),notes:"Imported from ALI payables.",source:"ALI"});});
 }
 arr(s.waiting).filter(x=>!skip("waiting")).forEach((x,i)=>followUps.push({id:uid("ali_follow",x.id,i),title:str(x.expected)||"Waiting for an update",person:str(x.person),dueDate:date(x.nextFollowup||x.dueDate),amount:num(x.amount),notes:str(x.notes)||str(x.reason),status:["complete","completed","resolved","done","received","paid"].includes(str(x.status).toLowerCase())?"Resolved":["followed up","followup","contacted"].includes(str(x.status).toLowerCase())?"Followed up":"Waiting",createdAt:new Date().toISOString(),source:"ALI"}));
 arr(s.scholarships).filter(x=>!skip("scholarships")).forEach((x,i)=>{if(!str(x.name))return;const st=str(x.status).toLowerCase();scholarships.push({id:uid("ali_sch",x.id,i),name:str(x.name),degreeLevel:str(x.degreeLevel),country:str(x.country),deadline:date(x.deadline),eligibility:str(x.eligibility),verified:false,status:({active:"Preparing",queued:"Researching",researching:"Researching",ready:"Preparing",applied:"Applied",waiting:"Waiting",offer:"Offer",closed:"Closed",completed:"Applied",not_eligible:"Not eligible"})[st]||"Researching",url:str(x.url),submissionDate:date(x.submissionDate),followupDate:date(x.followupDate),confirmation:str(x.confirmation),requiredDocuments:str(x.requiredDocuments),nextAction:str(x.nextAction)||"Verify current deadline and eligibility from the official source.",notes:str(x.notes),source:"ALI"});});
 arr(s.career).forEach((x,i)=>{const role=str(x.position||x.role),company=str(x.company);if(!role&&!company)return;const st=str(x.stage).toLowerCase();jobs.push({id:uid("ali_job",x.id,i),role:role||"Role not specified",company:company||"Employer not recorded",email:str(x.email),phone:str(x.phone),applyUrl:str(x.applyUrl||x.url),deadline:date(x.deadline),status:({researching:"Researching",ready:"Preparing",applied:"Applied",followup:"Waiting",interview:"Interview",offer:"Offer",rejected:"Closed",withdrawn:"Closed"})[st]||"Researching",nextAction:str(x.notes),notes:str(x.notes),source:"ALI"});});
 const lessons=arr(obj(s.learning).lessons).filter((x,i)=>!skip("learning"));
 if(lessons.length){const complete=lessons.filter(x=>str(x.status).toLowerCase()==="completed").length,active=lessons.find(x=>str(x.status).toLowerCase()==="in_progress");courses.push({id:uid("ali_course","qa_learning_roadmap",0),name:"QA Learning Roadmap (ALI)",category:"Technology",provider:"ALI Personal Command Center",status:complete===lessons.length?"Completed":(complete||active)?"In progress":"Not started",progress:Math.round(complete/lessons.length*100),totalLessons:lessons.length,completedLessons:complete,evidence:lessons.map(x=>[str(x.id),str(x.title),str(x.status),date(x.dateCompleted)].filter(Boolean).join(" · ")).join("\n"),nextAction:active?"Continue "+str(active.id)+" — "+str(active.title):complete===lessons.length?"All imported lessons completed.":"Start the first lesson.",lessonProgress:structuredClone(lessons),source:"ALI"});}
 const g=obj(s.growth),steps=arr(g.steps).filter(x=>!skip("growth")),gTitle=skip("growth")?"":str(g.title); let growthId="";
 if(gTitle||steps.length){growthId=uid("ali_project","growth",0);const complete=steps.filter(x=>!!x.done).length;projects.push({id:growthId,name:gTitle||"ALI Growth Project",status:steps.length&&complete===steps.length?"Completed":complete?"In progress":"Planning",progress:steps.length?Math.round(complete/steps.length*100):0,outcome:"Imported from ALI Personal Command Center growth plan.",nextAction:str(steps.find(x=>!x.done)?.text)||"Review next milestone.",assets:[],assetDocumentIds:[],source:"ALI"});steps.forEach((x,i)=>{if(str(x.text))tasks.push({id:uid("ali_growth",x.id,i),title:str(x.text),category:"Quick Win",priority:"Normal",projectId:growthId,nextAction:"Growth project step imported from ALI.",done:!!x.done,source:"ALI"});});}
 const idMap=new Map(),ids=new Set();
 arr(skip("timetable")?[]:s.timetable).forEach((b,i)=>{const start=str(b.start),end=str(b.end),label=str(b.label);if(!validTime(start)||!validTime(end)||start===end||!label)return;let id=uid("ali_tb",b.id,i);while(ids.has(id))id=uid("ali_tb",b.id,i);ids.add(id);if(b.id!=null)idMap.set(String(b.id),id);timetable.push({id,start,end,label,source:"ALI"});});
 for(const [day,entry] of Object.entries(obj(s.dailyLog))){if(!date(day))continue;const mapped={};for(const [oldId,v] of Object.entries(obj(entry?.blocks))){const id=idMap.get(String(oldId)),st=str(v).toLowerCase();if(id&&["planned","completed","missed","skipped"].includes(st))mapped[id]=st;}if(Object.keys(mapped).length)timetableLog[day]=mapped;if(entry?.checkin)systemLogs.push({id:uid("ali_log","checkin_"+day,0),at:day+"T12:00:00.000Z",action:"ALI daily check-in",entity:"daily check-in",entityId:day,detail:"Historical ALI daily check-in marked complete."});}
 arr(s.archive).forEach((x,i)=>{if(str(x.title))systemLogs.push({id:uid("ali_archive",x.id||"archive_"+i,i),at:date(x.date)?date(x.date)+"T12:00:00.000Z":new Date().toISOString(),action:"Imported ALI archive item",entity:str(x.category)||"archive",entityId:str(x.id)||"ali-archive-"+i,detail:str(x.title)});});
 const skipped=Object.entries(flags).filter(([k,v])=>v&&(k==="timetable"?!includeTimetable:!includeDefaults)).map(([k])=>k);
 return {sourceData:s,fingerprint:fingerprint(s),tasks,transactions,jobs,scholarships,courses,projects,followUps,systemLogs,timetable,timetableLog,replaceTimetable:!!replaceTimetable,counts:{localTasks:arr(s.localTasks).length,moneyTransactions:transactions.length,waiting:followUps.length,scholarships:scholarships.length,career:jobs.length,lessons:lessons.length,growthSteps:steps.length,timetable:timetable.length,historyDays:Object.keys(timetableLog).length,archive:arr(s.archive).length,skippedStarterCategories:skipped}};
}
function inject(){
 const page=$("page-data"),grid=page?.querySelector(".grid.two-col");if(!grid||$("aliImportCard"))return;
 const markup=[
 '<section class="card" id="aliImportCard" style="margin-top:16px">',
 '<div class="sectionhead"><div><h2>Import your existing ALI data</h2><p>Bring your saved ALI Personal Command Center records into this combined workspace.</p></div><span class="tag">Local data migration</span></div>',
 '<div class="notice">The complete original ALI JSON is retained in your Northstar backup. ClickUp credentials and API keys are not imported.</div>',
 '<div class="field" style="margin-top:10px"><label for="aliImportJson">ALI workspace JSON</label><textarea id="aliImportJson" rows="7" placeholder="Paste the JSON copied from the old ALI app here…" style="width:100%;font:11px/1.5 monospace;min-height:150px"></textarea></div>',
 '<div class="import-actions" style="margin-top:9px"><input id="aliImportFile" type="file" accept=".json,application/json" aria-label="Choose ALI workspace JSON file">',
 '<label style="display:flex;gap:8px;align-items:center;font-size:11px;margin:7px 0"><input type="checkbox" id="aliReplaceTimetable" checked> Replace the current schedule with an imported timetable (backup retained)</label>',
 '<label style="display:flex;gap:8px;align-items:center;font-size:11px;margin:7px 0"><input type="checkbox" id="aliIncludeTimetable"> Include the exact preset ALI timetable separately</label>',
 '<label style="display:flex;gap:8px;align-items:center;font-size:11px;margin:7px 0"><input type="checkbox" id="aliIncludeDefaults"> Include all other detected starter/sample records (money, waiting, scholarships, learning, growth)</label>',
 '<button type="button" class="button" id="aliPreviewButton">Preview imported data</button><button type="button" class="button primary" id="aliImportButton" disabled>Import all ALI data</button></div>',
 '<div class="import-note" style="margin-top:10px"><b>Get the data from your old ALI site:</b> open it, press <b>F12</b>, open <b>Console</b>, and run:<br><code>copy(JSON.stringify(typeof state !== "undefined" ? state : JSON.parse(localStorage.getItem("ali_personal_command_center_v2") || "null"), null, 2))</code><br>Paste the copied JSON above, preview it, then import it.</div>',
 '<div id="aliImportPreview" class="import-status" role="status" aria-live="polite" style="margin-top:12px"></div>',
 '<div class="footer-note">The old October 2026 checklist remains in the preserved ALI snapshot, not in the current rolling 7-Day Plan. Duplicate records are skipped. ClickUp remains separate and read-only.</div></section>'
 ].join("");
 grid.insertAdjacentHTML("afterend",markup);
}
let pending=null;
function preview(){
 const raw=$("aliImportJson").value||"",button=$("aliImportButton"),out=$("aliImportPreview");
 if(!raw.trim()){pending=null;button.disabled=true;out.textContent="Paste or select an ALI workspace JSON file first.";return;}
 if(new TextEncoder().encode(raw).byteLength>2*1024*1024){pending=null;button.disabled=true;out.textContent="ALI JSON is larger than 2 MB.";return;}
 try{
  const parsed=JSON.parse(raw.replace(/^\uFEFF/,"")),fp=fingerprint(parsed),meta=API.getSnapshot().aliImportMeta;
  if(meta?.fingerprint===fp)throw Error("This exact ALI export has already been imported.");
  pending=build(parsed,$("aliReplaceTimetable").checked,$("aliIncludeDefaults").checked,$("aliIncludeTimetable").checked);pending.fingerprint=fp;
  const c=pending.counts,rows=[["Local tasks",c.localTasks],["Money records",c.moneyTransactions],["Follow-ups",c.waiting],["Scholarships",c.scholarships],["Career items",c.career],["Learning lessons",c.lessons],["Growth steps",c.growthSteps],["Timetable blocks",c.timetable],["History days",c.historyDays],["Archive items",c.archive]];
  out.innerHTML='<div class="notice"><b>Ready to import.</b> Existing Northstar data will be kept; exact duplicate records are skipped.</div><div class="mini-stats" style="margin-top:9px">'+rows.map(([k,v])=>'<div class="mini"><small>'+k+'</small><b>'+v+'</b></div>').join("")+'</div><div class="footer-note" style="margin-top:9px">'+(c.skippedStarterCategories.length?"Detected starter categories skipped by default: "+esc(c.skippedStarterCategories.join(", "))+". ":"")+(pending.replaceTimetable?"The imported ALI timetable replaces the current schedule; a rollback copy is retained.":"Current timetable remains active.")+" The original ALI JSON is saved in the backup.</div>";
  button.disabled=false;
 }catch(e){pending=null;button.disabled=true;out.textContent="Could not preview ALI data: "+(e.message||"Invalid JSON");}
}
function importData(){
 if(!pending)return;const c=pending.counts;
 const ok=confirm("Import ALI data into the combined Northstar workspace?\n\nTasks: "+c.localTasks+"\nMoney records: "+c.moneyTransactions+"\nFollow-ups: "+c.waiting+"\nScholarships: "+c.scholarships+"\nCareer items: "+c.career+"\nLearning lessons: "+c.lessons+"\nGrowth steps: "+c.growthSteps+"\nTimetable blocks: "+c.timetable+"\n\nExisting Northstar records stay. Detected duplicates are skipped.");
 if(!ok)return;$("aliImportButton").disabled=true;
 const result=API.importAliData(pending);
 if(!result?.ok){$("aliImportButton").disabled=false;$("aliImportPreview").textContent="Import failed: "+(result?.error||"Workspace rejected the import.");return;}
 const total=Object.values(result.added||{}).reduce((n,v)=>n+(Number(v)||0),0);
 $("aliImportPreview").innerHTML='<div class="notice"><b>ALI data imported into this browser workspace.</b><br>'+total+' new records added. Duplicate records were skipped. Export a COMPLETE ZIP backup now.</div><div class="mini-stats" style="margin-top:9px">'+Object.entries(result.added||{}).map(([k,v])=>'<div class="mini"><small>'+esc(k)+'</small><b>'+Number(v||0)+'</b></div>').join("")+'</div>';
 $("aliImportJson").value="";$("aliImportFile").value="";pending=null;
}
document.addEventListener("click",e=>{if(e.target.closest("#aliPreviewButton"))preview();if(e.target.closest("#aliImportButton"))importData();});
document.addEventListener("change",async e=>{
 if(e.target.id==="aliImportFile"&&e.target.files?.[0]){try{$("aliImportJson").value=await e.target.files[0].text();preview();}catch(err){$("aliImportPreview").textContent="File read failed: "+err.message;}}
 if(e.target.id==="aliReplaceTimetable"||e.target.id==="aliIncludeDefaults"||e.target.id==="aliIncludeTimetable")pending=null;
});
inject();
})();