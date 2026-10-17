const LISTS={today:"1100370000105520",week:"1100370000105524",waiting:"1100370000105526",completed:"1100370000105521",later:"1100370000105536",money:"1100370000105525",career:"1100370000105527"};
const names={today:"01 — TODAY",week:"02 — THIS WEEK",waiting:"03 — WAITING FOR SOMEONE",completed:"04 — COMPLETED",later:"05 — LATER",money:"06 — MONEY CONTROL",career:"07 — CAREER COMMAND CENTER"};
const defaultStatus={today:"to do",week:"to do",waiting:"waiting",completed:"completed",later:"exploring",money:"pending",career:"researching"};
const auth=()=>({Authorization:process.env.CLICKUP_API_TOKEN,"Content-Type":"application/json"});
async function api(path,opt={}){const r=await fetch("https://api.clickup.com/api/v2"+path,{...opt,headers:{...auth(),...(opt.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw Error("ClickUp "+r.status);return d;}
async function tasks(list){const out=[];for(let p=0;p<5;p++){const d=await api("/list/"+list+"/task?include_closed=true&subtasks=true&page="+p);out.push(...(d.tasks||[]));if((d.tasks||[]).length<100)break;}return out;}
const active=t=>!["completed","closed","done","archived"].includes(String(t?.status?.status||"").toLowerCase());
const norm=s=>String(s||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
function amount(s){const m=String(s).replace(/,/g,"").match(/(?:pkr|rs\.?|rupees?)?\s*(\d{3,7})/i);return m?Number(m[1]):null;}
function listFor(s){s=s.toLowerCase();if(/money|salary|payment|receivable|payable|owe|loan|overtime|cash/.test(s))return"money";if(/waiting|follow.?up|pending from/.test(s))return"waiting";if(/career|job|interview|cv|resume|linkedin|application/.test(s))return"career";if(/later|park|someday|revisit/.test(s))return"later";return"today";}
async function plan(command){const raw=String(command||"").trim();if(!raw)return{ok:false,error:"Empty command"};
 const id=raw.match(/(?:complete|done|finish)\s+(?:task\s+)?([a-z0-9_-]{4,})/i);if(id){const t=await api("/task/"+id[1]);return{ok:true,needsConfirmation:true,action:"complete",taskId:t.id,summary:"Complete “"+t.name+"” and move it to COMPLETED."};}
 const archive=raw.match(/(?:archive|close)\s+(?:task\s+)?([a-z0-9_-]{4,})/i);if(archive){const t=await api("/task/"+archive[1]);return{ok:true,needsConfirmation:true,action:"archive",taskId:t.id,summary:"Archive “"+t.name+"”."};}
 const st=raw.match(/(?:set|change|mark|update)\s+(?:task\s+)?([a-z0-9_-]{4,})\s+(?:to|as)\s+(.+)$/i);if(st){const t=await api("/task/"+st[1]);return{ok:true,needsConfirmation:true,action:"update",taskId:t.id,status:st[2].trim().replace(/[.]$/,""),summary:"Set “"+t.name+"” to “"+st[2].trim()+"”."};}
 const rec=/received|got|paid me|payment received|money received/i.test(raw);if(rec){const a=amount(raw),p=["huvard","hudvard","salman","frpmc"].find(x=>raw.toLowerCase().includes(x));if(!a||!p)return{ok:true,summary:"Give exact payer and amount, e.g. “I received PKR 5,000 from Huvard”."};const [ms,ws]=await Promise.all([tasks(LISTS.money),tasks(LISTS.waiting)]);const mt=ms.find(t=>active(t)&&Number((t.custom_fields||[]).find(f=>String(f.name).toLowerCase()==="amount")?.value||0)===a&&norm(t.name).includes(p));const wt=ws.find(t=>active(t)&&norm(t.name).includes(p)&&norm(t.name).includes(String(a)));const actions=[];if(mt)actions.push({taskId:mt.id,status:"received/paid"});if(wt)actions.push({taskId:wt.id,status:"received"});if(!actions.length)return{ok:true,summary:"No matching active Money/Waiting record found."};return{ok:true,needsConfirmation:true,action:"multi-update",actions,summary:"Mark PKR "+a.toLocaleString()+" from "+p.toUpperCase()+" as received."};}
 if(/^(create|add|capture|remember|make)\s+(a\s+)?(task|item|todo|to do)\b/i.test(raw)){const name=raw.replace(/^(create|add|capture|remember|make)\s+(a\s+)?(task|item|todo|to do)\s*[:\\-]?\s*/i,"").trim();const k=listFor(raw);const ts=await tasks(LISTS[k]);const dup=ts.find(t=>active(t)&&norm(t.name)===norm(name));if(dup)return{ok:true,summary:"Duplicate prevented: “"+dup.name+"” already exists in "+names[k]+"."};return{ok:true,needsConfirmation:true,action:"create",list:k,name,summary:"Create “"+name+"” in "+names[k]+"."};}
 return{ok:true,summary:"Try: create task: … · complete <task-id> · archive <task-id> · set <task-id> to <status> · I received PKR 5,000 from Huvard."};}
async function execute(p){if(p.action==="complete"){await api("/task/"+p.taskId,{method:"PUT",body:JSON.stringify({status:"completed"})});return{message:"Task completed in ClickUp.",taskId:p.taskId};}if(p.action==="create"){const d=await api("/list/"+LISTS[p.list]+"/task",{method:"POST",body:JSON.stringify({name:p.name,status:defaultStatus[p.list]||"to do",priority:3,markdown_content:"Created by ALI Personal Command Center Operator."})});return{message:"Created “"+p.name+"” in "+names[p.list]+".",task:d};}if(p.action==="update"){await api("/task/"+p.taskId,{method:"PUT",body:JSON.stringify({status:p.status})});return{message:"ClickUp task updated.",taskId:p.taskId};}if(p.action==="multi-update"){for(const a of p.actions){const task=await api("/task/"+a.taskId);await api("/task/"+a.taskId,{method:"PUT",body:JSON.stringify({status:a.status})});if(/received|paid/i.test(a.status)){const f=(task.custom_fields||[]).find(x=>String(x.name||"").toLowerCase()==="payment status");const o=f?.type_config?.options?.find(x=>/received|paid|completed/i.test(String(x.name)));if(f&&o)await api("/task/"+a.taskId+"/field/"+f.id,{method:"POST",body:JSON.stringify({value:o.id})});}}return{message:"Money/waiting records updated.",results:p.actions};}if(p.action==="archive"){await api("/task/"+p.taskId,{method:"PUT",body:JSON.stringify({archived:true})});return{message:"Task archived in ClickUp.",taskId:p.taskId};}throw Error("Unsupported action");}
export default async function handler(req,res){
  // Operator requests can contain private task and financial context; never cache any response.
  res.setHeader("Cache-Control","private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options","nosniff");
  if(req.method!=="POST"){
    res.setHeader("Allow","POST");
    return res.status(405).json({ok:false,error:"Method not allowed"});
  }
  const key=process.env.COMMAND_CENTER_ACCESS_KEY;
  if(!key||req.headers?.["x-command-center-key"]!==key)return res.status(401).json({ok:false,error:"Unauthorized"});
  if(!process.env.CLICKUP_API_TOKEN)return res.status(503).json({ok:false,error:"Operator service is not configured"});
  let b;
  try { b=typeof req.body==="string"?JSON.parse(req.body):req.body||{}; }
  catch { return res.status(400).json({ok:false,error:"Invalid JSON request body"}); }
  try{
    const p=await plan(b.command);
    if(b.mode==="plan")return res.status(200).json(p);
    if(b.mode==="execute"){
      if(b.confirm!==true)return res.status(400).json({ok:false,error:"Explicit confirmation required"});
      if(!p.needsConfirmation)return res.status(409).json({ok:false,error:"Command is no longer actionable",plan:p});
      return res.status(200).json({ok:true,...await execute(p)});
    }
    return res.status(400).json({ok:false,error:"mode must be plan or execute"});
  }catch{
    // Do not expose ClickUp, network, or upstream error details to callers.
    return res.status(502).json({ok:false,error:"Operator request failed. Check the connection and try again."});
  }
}
