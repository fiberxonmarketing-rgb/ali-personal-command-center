export const config = { runtime: "nodejs" };

const SPREADSHEET_ID =
  process.env.GOOGLE_SPREADSHEET_ID || "1QRLTfM2H15DcgyZzwABWqymEf9VdIoemvkh3yKdBrqU";

const PUBLISHED =
  "https://docs.google.com/spreadsheets/d/e/2PACX-1vT0jL-PPwWqINqBHS-c8WkoduCGlgv7DlCOuDRs0ItrIQFZ1dSWV4vDoNcavqVJI8g67VDc4yinAWVF/pubhtml";

const wanted = [
  "Daily Learning Checklist","DAILY CHECKIN","scholarships","Jobs","Sheet12",
  "New Learning Roadmapimp mails","Realstate","Projects","Courses","raw data"
];

function csv(text) {
  const rows=[]; let row=[], cell="", q=false;
  for(let i=0;i<text.length;i++){
    const c=text[i], n=text[i+1];
    if(c==='"'){ if(q && n==='"'){cell+='"';i++;} else q=!q; }
    else if(c==="," && !q){row.push(cell);cell="";}
    else if((c==="\n"||c==="\r") && !q){
      if(c==="\r" && n==="\n") i++;
      row.push(cell);cell="";
      if(row.some(v=>String(v).trim()!=="")) rows.push(row);
      row=[];
    } else cell+=c;
  }
  if(cell!==""||row.length){row.push(cell);if(row.some(v=>String(v).trim()!==""))rows.push(row);}
  return rows;
}
function clean(v){ return String(v ?? "").trim(); }
function header(row){ return row.map(clean); }
function classify(rows){
  const h=header(rows[0]||[]).join(" | ").toLowerCase();
  if(h.includes("lesson #") || (h.includes("day #") && h.includes("topic / module task"))) return "Daily Learning Checklist";
  if(h.includes("your time") && h.includes("activity")) return "DAILY CHECKIN";
  if(h.includes("company") && h.includes("application date") && h.includes("response (drop down list)")) return "scholarships";
  if(h.includes("company name") && h.includes("role title") && h.includes("interview stage")) return "Jobs";
  if(h.startsWith("d | role title") || h.includes("d | role title | application date")) return "Sheet12";
  if(h.includes("phase") && h.includes("focus") && h.includes("learning")) return "New Learning Roadmapimp mails";
  if(h.includes("property name & location")) return "Realstate";
  if(h.includes("project name") && h.includes("why stuck / paused") && h.includes("priority")) return "Projects";
  if(h.includes("company") && h.includes("role title") && h.includes("date")) return "Courses";
  if(h.includes("job number")) return "raw data";
  return null;
}
function parseDate(v){
  const s=clean(v); if(!s) return null;
  const d=new Date(s); if(!Number.isNaN(d.getTime())) return d;
  const m=s.match(/(20\d{2})[^0-9]+(\d{1,2})[^0-9]+(\d{1,2})/);
  if(m) return new Date(Number(m[1]),Number(m[2])-1,Number(m[3]));
  const months={january:0,february:1,march:2,april:3,may:4,june:5,july:6,august:7,september:8,october:9,november:10,december:11};
  const mm=s.toLowerCase().match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2}),?\s*(20\d{2})/);
  if(mm) return new Date(Number(mm[3]),months[mm[1]],Number(mm[2]));
  return null;
}
function days(d){ return Math.ceil((d-new Date())/86400000); }
function priorityItems(sheets){
  const out=[];
  const sch=sheets.scholarships?.rows||[];
  for(const r of sch.slice(1)){
    const name=clean(r[0]), raw=clean(r[1]), status=clean(r[3]||r[2]);
    if(!name || /^scholarship name$/i.test(name)) continue;
    const d=parseDate(raw); if(!d) continue;
    const left=days(d); let score=20;
    if(left<0) score+=50; else if(left<=2) score+=45; else if(left<=7) score+=35; else if(left<=30) score+=20;
    if(/submitted|accepted|offer|completed/i.test(status)) score-=60;
    out.push({category:"SCHOLARSHIP",title:name,detail:(left<0?"OVERDUE":left===0?"DUE TODAY":left+" days left")+" · "+(status||"Not started"),date:d.toISOString().slice(0,10),score});
  }
  const jobs=sheets.Jobs?.rows||[];
  for(const r of jobs.slice(1)){
    const company=clean(r[0]), role=clean(r[1]), status=clean(r[4]);
    if(!company || /^job title/i.test(company) || !role) continue;
    let score=15; if(/interview|walk-in|follow|pending/i.test(status)) score+=25; if(/offer/i.test(status)) score+=40;
    out.push({category:"CAREER",title:role+" — "+company,detail:status||"Not started",score});
  }
  const projects=sheets.Projects?.rows||[];
  for(const r of projects.slice(1)){
    const name=clean(r[1]), status=clean(r[5]), pri=clean(r[8]);
    if(!name || /^project name$/i.test(name)) continue;
    let score=/high/i.test(pri)?20:/medium/i.test(pri)?10:5; if(/active/i.test(status)) score+=5; if(/stuck|paused/i.test(r[7])) score+=4;
    out.push({category:"PROJECT",title:name,detail:(pri||"Unrated")+" · "+(status||"Unknown"),score});
  }
  const learning=sheets["Daily Learning Checklist"]?.rows||[];
  for(const r of learning.slice(1)){
    const topic=clean(r[9]), status=clean(r[10]);
    if(!topic || !/pending|not started/i.test(status)) continue;
    out.push({category:"LEARNING",title:topic,detail:"Pending in daily learning checklist",score:10});
  }
  return out.sort((a,b)=>b.score-a.score).slice(0,12);
}

async function accessToken(){
  const refresh=process.env.GOOGLE_REFRESH_TOKEN;
  const clientId=process.env.GOOGLE_CLIENT_ID;
  const clientSecret=process.env.GOOGLE_CLIENT_SECRET;
  if(!refresh || !clientId || !clientSecret) return null;
  const body=new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:refresh,grant_type:"refresh_token"});
  const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body});
  const d=await r.json();
  if(!r.ok || !d.access_token) throw new Error("Google OAuth token refresh failed");
  return d.access_token;
}

async function privateSheets(){
  const token=await accessToken();
  if(!token) return null;
  const metaUrl="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(SPREADSHEET_ID)+"?fields=sheets(properties(sheetId,title))";
  const mr=await fetch(metaUrl,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
  const md=await mr.json();
  if(!mr.ok) throw new Error(md.error?.message||"Google Sheets metadata request failed");
  const tabs=(md.sheets||[]).map(s=>s.properties).filter(Boolean);
  const results=await Promise.all(tabs.map(async tab=>{
    const range=encodeURIComponent(tab.title)+"!A:Z";
    const u="https://sheets.googleapis.com/v4/spreadsheets/"+encodeURIComponent(SPREADSHEET_ID)+"/values/"+range;
    const r=await fetch(u,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    if(!r.ok) return null;
    const d=await r.json();
    const rows=d.values||[];
    const name=classify(rows);
    return name?{name,gid:String(tab.sheetId),rows}:null;
  }));
  const sheets={};
  for(const x of results.filter(Boolean)){ if(!sheets[x.name]) sheets[x.name]={gid:x.gid,headers:x.rows[0]||[],rows:x.rows}; }
  return sheets;
}

async function publishedSheets(){
  const page=await fetch(PUBLISHED,{headers:{"user-agent":"ALI-Command-Center/1.0"},cache:"no-store"});
  if(!page.ok) throw new Error("Google published tracker returned HTTP "+page.status);
  const html=await page.text();
  const gids=[...new Set(["0",...(html.match(/gid=\d+/g)||[]).map(x=>x.slice(4))])];
  const results=await Promise.all(gids.slice(0,30).map(async gid=>{
    const u=PUBLISHED.replace("/pubhtml","/pub")+"?gid="+encodeURIComponent(gid)+"&single=true&output=csv";
    const r=await fetch(u,{headers:{"user-agent":"ALI-Command-Center/1.0"},cache:"no-store"});
    if(!r.ok) return null;
    const rows=csv(await r.text()), name=classify(rows);
    return name?{name,gid,rows}:null;
  }));
  const sheets={};
  for(const x of results.filter(Boolean)){ if(!sheets[x.name]) sheets[x.name]={gid:x.gid,headers:x.rows[0]||[],rows:x.rows}; }
  return sheets;
}

export default async function handler(req,res){
  if(req.method!=="GET"){res.status(405).json({ok:false,error:"GET only"});return;}
  try{
    const sheets=(await privateSheets()) || await publishedSheets();
    const privateMode=Boolean(process.env.GOOGLE_REFRESH_TOKEN && process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
    const priorities=priorityItems(sheets);
    res.setHeader("Cache-Control","s-maxage=60, stale-while-revalidate=300");
    res.status(200).json({
      ok:true,
      source:privateMode?"Google Sheets API · private OAuth":"Google Sheets published tracker",
      private:privateMode,
      spreadsheetId:SPREADSHEET_ID,
      updatedAt:new Date().toISOString(),
      sheetCount:Object.keys(sheets).length,
      sheets:Object.fromEntries(Object.entries(sheets).map(([k,v])=>[k,{gid:v.gid,rows:v.rows.length-1,headers:v.headers}])),
      priorities
    });
  }catch(e){
    res.status(502).json({ok:false,error:e.message,source:"Google Sheets"});
  }
}
