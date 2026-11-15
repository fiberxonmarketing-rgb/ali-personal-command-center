(() => {
"use strict";
const API = window.NorthstarPlanning;
if (!API || !document.getElementById("nav") || !document.querySelector("main.main")) {
  console.error("Planning module unavailable: workspace bridge missing.");
  return;
}
const $ = id => document.getElementById(id);
const esc = v => String(v == null ? "" : v).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = p => p + "-" + (window.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now() + "-" + Math.random().toString(36).slice(2,8));
const today = () => { const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Karachi",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date()); return ["year","month","day"].map(k=>p.find(x=>x.type===k).value).join("-"); };
const addDays = (d,n) => { const a=d.split("-").map(Number); return new Date(Date.UTC(a[0],a[1]-1,a[2]+n,12)).toISOString().slice(0,10); };
const dayLabel = d => new Intl.DateTimeFormat("en-PK",{timeZone:"UTC",weekday:"short",day:"numeric",month:"short"}).format(new Date(d+"T12:00:00Z"));
const timeMin = t => { if(!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(String(t||""))) return null; const a=t.split(":").map(Number); return a[0]*60+a[1]; };
const nowMin = () => { const p=new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Karachi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date()); return Number(p.find(x=>x.type==="hour").value)*60+Number(p.find(x=>x.type==="minute").value); };
const snap = () => { const s=API.getSnapshot(); return {tasks:s.tasks||[],weekPlan:s.weekPlan||[],timetable:s.timetable||[],timetableLog:s.timetableLog||{},followUps:s.followUps||[]}; };
const notify = msg => { const el=$("toast"); if(el){el.textContent=msg;el.classList.add("show");window.setTimeout(()=>el.classList.remove("show"),2500);} };
const save = patch => { if(!API.update(patch)){notify("Save failed. Existing workspace data was preserved.");return false;} renderAll();return true; };
const blocksSorted = a => a.slice().sort((x,y)=>timeMin(x.start)-timeMin(y.start));
const activeBlock = (b,m) => { const s=timeMin(b.start),e=timeMin(b.end); if(s===null||e===null||s===e)return false;return e>s ? m>=s&&m<e : m>=s||m<e; };
const currentPair = blocks => { const a=blocksSorted(blocks); if(!a.length)return {now:null,next:null}; const m=nowMin(),i=a.findIndex(x=>activeBlock(x,m)); if(i>=0)return {now:a[i],next:a.slice(i+1)[0]||a[0]}; return {now:null,next:a.find(x=>timeMin(x.start)>m)||a[0]}; };
const statusFor = (logs,id) => logs&&logs[id] ? logs[id] : "planned";
const dayLog = (logs,date) => logs[date]&&typeof logs[date]==="object" ? logs[date] : {};
function ensureCss(){
 const css=".planner-intro{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap;margin-bottom:12px}.planner-kpis{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:9px;margin:12px 0}.planner-kpi{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:11px}.planner-kpi small{display:block;color:var(--muted);font-size:9px;text-transform:uppercase;letter-spacing:.08em}.planner-kpi strong{display:block;font-size:18px;margin-top:4px}.planner-muted{font-size:10px;color:var(--muted);line-height:1.5}.planner-now-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.planner-now{background:var(--panel);border:1px solid var(--line);border-radius:10px;padding:12px;min-width:0}.planner-now.current{border-color:var(--green)}.planner-now small{font-size:9px;letter-spacing:.08em;font-weight:850;color:var(--green)}.planner-now strong{display:block;font-size:14px;margin:6px 0;overflow-wrap:anywhere}.planner-now p{font-size:10px;color:var(--muted);margin:0}.planner-form{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(120px,.8fr) auto;gap:8px;align-items:end}.planner-field{display:grid;gap:5px;min-width:0}.planner-field label{font-size:10px;color:var(--muted);font-weight:750}.planner-field input,.planner-field select,.planner-block input{width:100%;min-width:0;background:var(--panel);border:1px solid var(--line);border-radius:8px;color:var(--ink);padding:8px;font:inherit;font-size:11px}.planner-days{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:12px}.planner-day{border:1px solid var(--line);border-radius:10px;padding:12px;min-width:0}.planner-day.today{border-color:var(--green)}.planner-day-head{display:flex;justify-content:space-between;gap:8px;align-items:center}.planner-day-head strong{font-size:11px}.planner-task{display:flex;align-items:flex-start;gap:8px;padding:9px 0;border-top:1px solid var(--line)}.planner-task-main{flex:1;min-width:0}.planner-task-main strong{display:block;font-size:11px;overflow-wrap:anywhere}.planner-task-main small{display:block;color:var(--muted);font-size:9px;margin-top:3px;line-height:1.4}.planner-task.done strong{text-decoration:line-through;color:var(--muted)}.planner-empty{border:1px dashed var(--line);border-radius:9px;padding:13px;text-align:center;color:var(--muted);font-size:10px;margin-top:8px}.planner-block-list,.planner-follow-list{display:grid;gap:8px;margin-top:12px}.planner-block{display:grid;grid-template-columns:105px minmax(0,1fr) auto auto;gap:8px;align-items:center;padding:9px;border:1px solid var(--line);border-radius:9px}.planner-block.now{border-color:var(--green)}.planner-block-times{display:grid;grid-template-columns:1fr 1fr;gap:5px}.planner-block-status{font-size:9px;color:var(--muted);margin-top:4px}.planner-follow{display:flex;align-items:flex-start;gap:9px;padding:10px;border:1px solid var(--line);border-radius:9px}.planner-follow-main{flex:1;min-width:0}.planner-follow-main strong{display:block;font-size:11px}.planner-follow-main small{display:block;font-size:9px;color:var(--muted);margin-top:3px}.planner-status{font-size:9px;border:1px solid var(--line);border-radius:99px;padding:4px 7px;white-space:nowrap}.planner-status.overdue{color:var(--red);border-color:var(--red)}.planner-status.resolved{color:var(--green);border-color:var(--green)}.planner-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}@media(max-width:760px){.planner-days{grid-template-columns:1fr}.planner-form{grid-template-columns:1fr}.planner-now-grid{grid-template-columns:1fr}.planner-block{grid-template-columns:1fr auto}.planner-block-times{grid-template-columns:1fr 1fr}}@media(max-width:480px){.planner-kpis{grid-template-columns:1fr 1fr}.planner-kpi:last-child{grid-column:1/-1}.planner-block{grid-template-columns:1fr}}";
 const st=document.createElement("style");st.id="northstar-ali-planning-css";st.textContent=css;document.head.appendChild(st);
}
function injectUi(){
 const nav=$("nav"),main=document.querySelector("main.main"); if(!nav||!main)return;
 const moneyNav=nav.querySelector('[data-page="money"]');
 if(!nav.querySelector('[data-page="weekplan"]')) moneyNav.insertAdjacentHTML("beforebegin",'<button data-page="weekplan"><span class="ico">▦</span>7-Day Plan</button><button data-page="timetable"><span class="ico">◷</span>Timetable</button><button data-page="followups"><span class="ico">↗</span>Waiting / Follow-ups</button>');
 main.insertAdjacentHTML("beforeend",'<section class="page" id="page-weekplan"><div class="pagehead"><div class="eyebrow">PLAN THE NEXT SEVEN DAYS</div><h1>7-Day Plan</h1><p>Assign existing tasks to each day. A task is linked by its ID, never copied.</p></div><div class="card"><div class="planner-intro"><div><h2>Build a realistic week</h2><p class="planner-muted">Create tasks once in Today & Priorities, then assign them here. Assigning a task to another date moves it rather than duplicating it.</p></div><button type="button" class="button small" data-page="today">Open Today</button></div><div class="planner-form"><div class="planner-field"><label for="weekTaskSelect">Existing open task</label><select id="weekTaskSelect"></select></div><div class="planner-field"><label for="weekDateSelect">Plan for</label><select id="weekDateSelect"></select></div><button type="button" class="button primary" id="weekAssign">Add to day</button></div><div id="weekKpis" class="planner-kpis"></div><div id="weekDays" class="planner-days"></div><div class="planner-muted" style="margin-top:12px">A blank plan is intentional. No outdated October checklist or unverified deadline is copied into the new week.</div></div></section><section class="page" id="page-timetable"><div class="pagehead"><div class="eyebrow">DAILY EXECUTION · PAKISTAN TIME</div><h1>Timetable</h1><p>Edit your day, follow what is happening now, and record what was completed.</p></div><div class="card"><div class="planner-intro"><div><h2>Daily time blocks · PKT</h2><p class="planner-muted">These are editable starter blocks, not fixed prayer times. Adjust for actual local timings and your current routine.</p></div><button type="button" class="button small" data-page="weekplan">Open 7-Day Plan</button></div><div id="timeNowNext"></div><div id="timeKpis" class="planner-kpis"></div><div id="timeBlocks" class="planner-block-list"></div><div style="border-top:1px solid var(--line);margin-top:14px;padding-top:12px"><h2>Add time block</h2><div class="planner-form"><div class="planner-field"><label for="blockLabel">Activity</label><input id="blockLabel" maxlength="100" placeholder="Focus work / study"></div><div class="planner-field"><label for="blockStart">Start</label><input id="blockStart" type="time" value="16:30"></div><div class="planner-field"><label for="blockEnd">End</label><input id="blockEnd" type="time" value="17:30"></div></div><div class="planner-actions"><button class="button primary" id="blockAdd" type="button">＋ Add block</button></div></div></div></section><section class="page" id="page-followups"><div class="pagehead"><div class="eyebrow">DO NOT LEAVE THINGS HANGING</div><h1>Waiting / Follow-ups</h1><p>Track people, payments, documents or decisions you are waiting on.</p></div><div class="card"><div class="planner-intro"><div><h2>Follow-up queue</h2><p class="planner-muted">Only current, confirmed follow-ups belong here. Career applications and scholarships stay in their own pipelines.</p></div></div><div class="planner-form"><div class="planner-field"><label for="followTitle">What are you waiting for?</label><input id="followTitle" maxlength="120" placeholder="e.g. Overtime clearance"></div><div class="planner-field"><label for="followPerson">Person / organisation</label><input id="followPerson" maxlength="100" placeholder="Name"></div><div class="planner-field"><label for="followDate">Next follow-up</label><input id="followDate" type="date"></div></div><div class="planner-form" style="margin-top:9px"><div class="planner-field"><label for="followAmount">Amount (optional · PKR)</label><input id="followAmount" type="number" min="0" step="1" placeholder="0"></div><div class="planner-field"><label for="followNotes">Notes (optional)</label><input id="followNotes" maxlength="220" placeholder="Reference / next action"></div><button type="button" class="button primary" id="followAdd">＋ Add follow-up</button></div><div id="followKpis" class="planner-kpis"></div><div id="followList" class="planner-follow-list"></div></div></section>');
 const overview=$("page-overview");
 if(overview&&!$("overviewNowNext")) overview.querySelector(".grid.metrics").insertAdjacentHTML("afterend",'<section class="card" id="overviewNowNext" style="margin-bottom:16px"><div class="sectionhead"><div><h2>RIGHT NOW / NEXT</h2><p>Live from the editable daily timetable · PKT</p></div><button class="button small" data-page="timetable">Edit timetable ↗</button></div><div id="overviewNowNextBody"></div></section>');
 const todayPage=$("page-today");
 if(todayPage&&!$("todayPlanner")) todayPage.querySelector(".pagehead").insertAdjacentHTML("afterend",'<section class="card" id="todayPlanner" style="margin-bottom:16px"><div class="sectionhead"><div><h2>RIGHT NOW / NEXT</h2><p>Current time block and the very next planned block.</p></div><button class="button small" data-page="timetable">Full timetable ↗</button></div><div id="todayNowNextBody"></div><div class="sectionhead" style="margin-top:15px"><div><h2>Today&#39;s planned tasks</h2><p>Assigned in your rolling 7-Day Plan.</p></div><button class="button small" data-page="weekplan">Open 7-Day Plan ↗</button></div><div id="todayPlanned"></div></section>');
}
function nowNextHtml(s){
 const pair=currentPair(s.timetable),log=dayLog(s.timetableLog,today());
 return '<div class="planner-now-grid"><div class="planner-now current"><small>RIGHT NOW · '+(pair.now?'CURRENT BLOCK':'NO ACTIVE BLOCK')+'</small><strong>'+(pair.now?esc(pair.now.label):'Between scheduled blocks')+'</strong><p>'+(pair.now?esc(pair.now.start+'–'+pair.now.end)+' · '+esc(statusFor(log,pair.now.id).toUpperCase()):'Start a focus block or adjust the timetable.')+'</p></div><div class="planner-now"><small>NEXT UP</small><strong>'+(pair.next?esc(pair.next.label):'No next block set')+'</strong><p>'+(pair.next?esc(pair.next.start+'–'+pair.next.end)+' · '+esc(statusFor(log,pair.next.id).toUpperCase()):'Add a time block to set your next step.')+'</p></div></div>';
}
function renderFocus(s){
 const html=nowNextHtml(s);
 if($("overviewNowNextBody"))$("overviewNowNextBody").innerHTML=html;
 if($("todayNowNextBody"))$("todayNowNextBody").innerHTML=html;
 const taskMap=new Map(s.tasks.map(t=>[String(t.id),t]));
 const assigned=s.weekPlan.filter(x=>x.date===today());
 if($("todayPlanned")) $("todayPlanned").innerHTML=assigned.length?assigned.map(x=>{const t=taskMap.get(String(x.taskId));if(!t)return '<div class="planner-empty">A linked task no longer exists. <button type="button" class="button small" data-plan-remove="'+esc(x.id)+'">Remove link</button></div>';return '<div class="planner-task '+(t.done?'done':'')+'"><input class="check" type="checkbox" data-plan-done="'+esc(t.id)+'" '+(t.done?'checked':'')+' aria-label="Complete '+esc(t.title)+'"><div class="planner-task-main"><strong>'+esc(t.title)+'</strong><small>'+esc(t.category||'Task')+' · '+esc(t.priority||'Normal')+(t.nextAction?' · '+esc(t.nextAction):'')+'</small></div></div>';}).join(""):'<div class="planner-empty">No tasks assigned today. Add an existing task to the 7-Day Plan.</div>';
}
function renderWeek(s){
 const todayDate=today(),dates=Array.from({length:7},(_,i)=>addDays(todayDate,i)),taskMap=new Map(s.tasks.map(t=>[String(t.id),t])),open=s.tasks.filter(t=>!t.done);
 const taskSelect=$("weekTaskSelect"),oldTask=taskSelect.value;
 taskSelect.innerHTML='<option value="">Choose an open task…</option>'+open.slice().sort((a,b)=>String(a.title||"").localeCompare(String(b.title||""))).map(t=>'<option value="'+esc(t.id)+'">'+esc(t.title||'Untitled task')+' · '+esc(t.priority||'Normal')+'</option>').join("");
 if(open.some(t=>String(t.id)===oldTask))taskSelect.value=oldTask;
 const dateSelect=$("weekDateSelect"),oldDate=dateSelect.value;
 dateSelect.innerHTML=dates.map((d,i)=>'<option value="'+d+'">'+(i===0?'Today':i===1?'Tomorrow':dayLabel(d))+' · '+dayLabel(d)+'</option>').join("");
 if(dates.includes(oldDate))dateSelect.value=oldDate;
 const assignments=s.weekPlan.filter(x=>dates.includes(x.date));
 const done=assignments.filter(x=>taskMap.get(String(x.taskId))&&taskMap.get(String(x.taskId)).done).length;
 const days=new Set(assignments.map(x=>x.date)).size;
 $("weekKpis").innerHTML='<div class="planner-kpi"><small>Planned tasks</small><strong>'+assignments.length+'</strong></div><div class="planner-kpi"><small>Completed</small><strong>'+done+' / '+assignments.length+'</strong></div><div class="planner-kpi"><small>Days with a plan</small><strong>'+days+' / 7</strong></div>';
 $("weekDays").innerHTML=dates.map((d,i)=>{const items=assignments.filter(x=>x.date===d);const content=items.length?items.map(x=>{const t=taskMap.get(String(x.taskId));return t?'<div class="planner-task '+(t.done?'done':'')+'"><input class="check" type="checkbox" data-plan-done="'+esc(t.id)+'" '+(t.done?'checked':'')+' aria-label="Complete '+esc(t.title)+'"><div class="planner-task-main"><strong>'+esc(t.title)+'</strong><small>'+esc(t.category||'Task')+' · '+esc(t.priority||'Normal')+(t.dueDate?' · Due '+esc(t.dueDate):'')+'</small></div><button class="x" type="button" data-plan-remove="'+esc(x.id)+'" aria-label="Remove from plan">×</button></div>':'<div class="planner-task"><div class="planner-task-main"><strong>Task link missing</strong><small>Remove this broken plan link.</small></div><button class="x" type="button" data-plan-remove="'+esc(x.id)+'">×</button></div>';}).join(""):'<div class="planner-empty">No tasks planned.</div>';return '<section class="planner-day '+(i===0?'today':'')+'"><div class="planner-day-head"><strong>'+(i===0?'TODAY':i===1?'TOMORROW':dayLabel(d).toUpperCase())+'</strong><span class="tag">'+items.filter(x=>taskMap.get(String(x.taskId))?.done).length+'/'+items.length+' done</span></div><div class="planner-muted">'+d+'</div>'+content+'</section>';}).join("");
}
function overlapIntervals(b){const s=timeMin(b.start),e=timeMin(b.end);if(s===null||e===null||s===e)return null;return e>s?[[s,e]]:[[s,1440],[0,e]];}
function overlaps(all,candidate,except){const a=overlapIntervals(candidate);if(!a)return true;return all.filter(x=>x.id!==except).some(x=>{const b=overlapIntervals(x);return !b||a.some(i=>b.some(j=>Math.max(i[0],j[0])<Math.min(i[1],j[1])));});}
function renderTimetable(s){
 const date=today(),blocks=blocksSorted(s.timetable),log=dayLog(s.timetableLog,date);
 const complete=blocks.filter(b=>statusFor(log,b.id)==='completed').length,missed=blocks.filter(b=>statusFor(log,b.id)==='missed').length,skipped=blocks.filter(b=>statusFor(log,b.id)==='skipped').length;
 $("timeNowNext").innerHTML=nowNextHtml(s);
 $("timeKpis").innerHTML='<div class="planner-kpi"><small>Completed today</small><strong>'+complete+' / '+blocks.length+'</strong></div><div class="planner-kpi"><small>Missed / skipped</small><strong>'+missed+' / '+skipped+'</strong></div><div class="planner-kpi"><small>Completion rate</small><strong>'+(blocks.length?Math.round(complete/blocks.length*100):0)+'%</strong></div>';
 $("timeBlocks").innerHTML=blocks.length?blocks.map(b=>{const st=statusFor(log,b.id),now=activeBlock(b,nowMin());const btn=({planned:'✓ Complete',completed:'↺ Missed',missed:'→ Skipped',skipped:'↺ Reset'})[st]||'✓ Complete';return '<div class="planner-block '+(now?'now':'')+'" data-time-row="'+esc(b.id)+'"><div class="planner-block-times"><input type="time" data-start value="'+esc(b.start)+'" aria-label="Start"><input type="time" data-end value="'+esc(b.end)+'" aria-label="End"></div><div><input type="text" data-label maxlength="100" value="'+esc(b.label)+'" aria-label="Activity name"><div class="planner-block-status">'+esc(st.toUpperCase())+(now?' · RIGHT NOW':'')+'</div></div><div class="planner-actions"><button type="button" class="button small" data-cycle="'+esc(b.id)+'">'+btn+'</button><button type="button" class="button small" data-time-save="'+esc(b.id)+'">Save</button></div><button type="button" class="x" data-time-delete="'+esc(b.id)+'" aria-label="Delete block">×</button></div>';}).join(""):'<div class="planner-empty">No time blocks. Add one below.</div>';
}
function renderFollowups(s){
 const date=today(),items=s.followUps.slice().sort((a,b)=>(a.dueDate||'9999-12-31').localeCompare(b.dueDate||'9999-12-31'));
 const open=items.filter(x=>x.status!=='Resolved'),late=open.filter(x=>x.dueDate&&x.dueDate<date),due=open.filter(x=>x.dueDate===date);
 $("followKpis").innerHTML='<div class="planner-kpi"><small>Open items</small><strong>'+open.length+'</strong></div><div class="planner-kpi"><small>Overdue</small><strong>'+late.length+'</strong></div><div class="planner-kpi"><small>Due today</small><strong>'+due.length+'</strong></div>';
 $("followList").innerHTML=items.length?items.map(x=>{const overdue=x.status!=='Resolved'&&x.dueDate&&x.dueDate<date,st=x.status||'Waiting';return '<div class="planner-follow"><div class="planner-follow-main"><strong>'+esc(x.title)+'</strong><small>'+esc(x.person||'No contact recorded')+(x.dueDate?' · Follow up '+esc(x.dueDate):'')+(Number(x.amount)>0?' · PKR '+Number(x.amount).toLocaleString('en-PK'):'')+'</small>'+(x.notes?'<small>'+esc(x.notes)+'</small>':'')+'</div><span class="planner-status '+(st==='Resolved'?'resolved':overdue?'overdue':'')+'">'+(overdue?'Overdue':esc(st))+'</span><select class="pill-select" data-follow-status="'+esc(x.id)+'"><option '+(st==='Waiting'?'selected':'')+'>Waiting</option><option '+(st==='Followed up'?'selected':'')+'>Followed up</option><option '+(st==='Resolved'?'selected':'')+'>Resolved</option></select><button type="button" class="x" data-follow-delete="'+esc(x.id)+'" aria-label="Delete follow-up">×</button></div>';}).join(""):'<div class="planner-empty">No follow-ups recorded yet.</div>';
}
function renderAll(){
 if(!window.NorthstarPlanning)return;
 const s=snap();renderFocus(s);renderWeek(s);renderTimetable(s);renderFollowups(s);
}
function assignTask(){
 const s=snap(),taskId=$("weekTaskSelect").value,date=$("weekDateSelect").value;
 const task=s.tasks.find(t=>String(t.id)===String(taskId)&&!t.done);
 if(!task||!date)return notify("Choose an existing open task and a day.");
 const next=s.weekPlan.filter(x=>String(x.taskId)!==String(task.id));
 next.push({id:uid("plan"),date:date,taskId:task.id});
 if(save({weekPlan:next}))notify("Task assigned to "+dayLabel(date)+".");
}
function editBlock(id){
 const s=snap(),row=document.querySelector('[data-time-row="'+CSS.escape(id)+'"]');if(!row)return;
 const candidate={id:id,start:row.querySelector("[data-start]").value,end:row.querySelector("[data-end]").value,label:row.querySelector("[data-label]").value.trim()};
 if(!candidate.label||timeMin(candidate.start)===null||timeMin(candidate.end)===null||candidate.start===candidate.end)return notify("Enter a valid activity and start/end time.");
 if(overlaps(s.timetable,candidate,id))return notify("This block overlaps another timetable block.");
 if(save({timetable:s.timetable.map(x=>x.id===id?candidate:x)}))notify("Time block updated.");
}
function addBlock(){
 const s=snap(),label=$("blockLabel").value.trim(),start=$("blockStart").value,end=$("blockEnd").value,candidate={id:uid("block"),label:label,start:start,end:end};
 if(!label||timeMin(start)===null||timeMin(end)===null||start===end)return notify("Enter an activity and valid different times.");
 if(overlaps(s.timetable,candidate))return notify("This block overlaps an existing timetable block.");
 if(save({timetable:s.timetable.concat([candidate])})){ $("blockLabel").value="";notify("Time block added.");}
}
function cycleBlock(id){
 const s=snap(),date=today(),logs=Object.assign({},s.timetableLog),day=Object.assign({},dayLog(logs,date)),current=statusFor(day,id);
 day[id]=({planned:"completed",completed:"missed",missed:"skipped",skipped:"planned"})[current]||"completed";logs[date]=day;
 if(save({timetableLog:logs}))notify("Block marked "+day[id]+".");
}
function addFollow(){
 const s=snap(),title=$("followTitle").value.trim(),person=$("followPerson").value.trim(),dueDate=$("followDate").value,amount=Number($("followAmount").value||0),notes=$("followNotes").value.trim();
 if(!title)return notify("Enter what you are waiting for.");
 if(!Number.isFinite(amount)||amount<0)return notify("Enter a valid non-negative amount.");
 const item={id:uid("follow"),title:title,person:person,dueDate:dueDate,amount:amount,notes:notes,status:"Waiting",createdAt:new Date().toISOString()};
 if(save({followUps:[item].concat(s.followUps)})){["followTitle","followPerson","followDate","followAmount","followNotes"].forEach(k=>$(k).value="");notify("Follow-up added.");}
}
document.addEventListener("click",e=>{
 const p=e.target.closest("[data-page]");if(p)window.setTimeout(renderAll,0);
 if(e.target.closest("#weekAssign"))assignTask();
 if(e.target.closest("#blockAdd"))addBlock();
 if(e.target.closest("#followAdd"))addFollow();
 const removePlan=e.target.closest("[data-plan-remove]");if(removePlan){const s=snap();if(save({weekPlan:s.weekPlan.filter(x=>String(x.id)!==String(removePlan.dataset.planRemove))}))notify("Removed from plan. The task itself remains.");}
 const cycle=e.target.closest("[data-cycle]");if(cycle)cycleBlock(cycle.dataset.cycle);
 const update=e.target.closest("[data-time-save]");if(update)editBlock(update.dataset.timeSave);
 const delBlock=e.target.closest("[data-time-delete]");if(delBlock){const s=snap(),id=delBlock.dataset.timeDelete;if(confirm("Delete this timetable block? Existing daily logs are retained."))if(save({timetable:s.timetable.filter(x=>x.id!==id)}))notify("Time block deleted.");}
 const delFollow=e.target.closest("[data-follow-delete]");if(delFollow){const s=snap(),id=delFollow.dataset.followDelete;if(confirm("Delete this follow-up?"))if(save({followUps:s.followUps.filter(x=>x.id!==id)}))notify("Follow-up deleted.");}
 if(e.target.closest("[data-planner-add-task]"))API.openTask();
});
document.addEventListener("change",e=>{
 const done=e.target.closest("[data-plan-done]");if(done){if(!API.setTaskDone(done.dataset.planDone,done.checked)){done.checked=!done.checked;notify("Task status could not be saved.");}else renderAll();}
 const status=e.target.closest("[data-follow-status]");if(status){const s=snap();save({followUps:s.followUps.map(x=>x.id===status.dataset.followStatus?Object.assign({},x,{status:status.value}):x)});}
});
window.addEventListener("northstar:workspace-updated",renderAll);
window.addEventListener("focus",renderAll);
window.setInterval(renderAll,60000);
ensureCss();injectUi();renderAll();
})();