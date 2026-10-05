const LISTS={today:"1100370000105520",week:"1100370000105524",waiting:"1100370000105526",completed:"1100370000105521",later:"1100370000105536",money:"1100370000105525",career:"1100370000105527"};
export default async function handler(req,res){
  if(req.method!=="POST")return res.status(405).json({ok:false,error:"Method not allowed"});
  const key=process.env.COMMAND_CENTER_ACCESS_KEY;
  if(!key||req.headers["x-command-center-key"]!==key)return res.status(401).json({ok:false,error:"Unauthorized"});
  const b=typeof req.body==="string"?JSON.parse(req.body):req.body||{};
  if(b.confirm!==true)return res.status(400).json({ok:false,error:"Explicit confirmation required"});
  const name=String(b.name||"").trim(); const list=LISTS[b.list||"today"];
  if(!name||!list)return res.status(400).json({ok:false,error:"name and valid list are required"});
  const r=await fetch("https://api.clickup.com/api/v2/list/"+list+"/task",{method:"POST",headers:{Authorization:process.env.CLICKUP_API_TOKEN,"Content-Type":"application/json"},body:JSON.stringify({name,priority:3,status:"to do"})});
  const d=await r.json(); if(!r.ok)return res.status(r.status).json({ok:false,error:"ClickUp create failed",details:d});
  return res.status(200).json({ok:true,task:d});
}
