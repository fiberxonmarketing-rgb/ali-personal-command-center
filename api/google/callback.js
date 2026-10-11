import crypto from "node:crypto";

export const config = { runtime: "nodejs" };

const DEFAULT_REDIRECT = "https://ali-personal-command-center-seven.vercel.app/api/google/callback";
function redirectUri(){ return process.env.GOOGLE_REDIRECT_URI || DEFAULT_REDIRECT; }
function sign(value){
  return crypto.createHmac("sha256", process.env.GOOGLE_OAUTH_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || "change-me").update(value).digest("hex");
}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

export default async function handler(req,res){
  res.setHeader("Cache-Control","no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma","no-cache");
  res.setHeader("Referrer-Policy","no-referrer");
  res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Content-Security-Policy","default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  if(req.method!=="GET"){res.setHeader("Allow","GET");res.status(405).send("GET only");return;}
  try{
    const {code,state,error}=req.query||{};
    if(error) throw new Error("Google authorization was denied: "+error);
    if(!code||!state) throw new Error("Missing OAuth code/state");
    const raw=Buffer.from(String(state),"base64url").toString();
    const [ts,sig]=raw.split(".");
    if(!ts||!sig || Date.now()-Number(ts)>10*60*1000 || !crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(sign(ts)))){
      throw new Error("Invalid or expired OAuth state");
    }
    const body=new URLSearchParams({
      code:String(code),client_id:process.env.GOOGLE_CLIENT_ID||"",client_secret:process.env.GOOGLE_CLIENT_SECRET||"",
      redirect_uri:redirectUri(),grant_type:"authorization_code"
    });
    const r=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body});
    const d=await r.json();
    if(!r.ok||!d.refresh_token) throw new Error(d.error_description||"Google did not return a refresh token. Re-run authorization with consent.");
    res.status(200).setHeader("content-type","text/html; charset=utf-8");
    res.end(`<!doctype html><meta name="viewport" content="width=device-width"><title>Google Sheets Connected</title><style>body{font-family:system-ui;max-width:760px;margin:50px auto;padding:20px;background:#0b0f14;color:#eef2f7}code,pre{word-break:break-all;white-space:pre-wrap;background:#151b23;padding:14px;border-radius:8px}h1{font-size:24px}p{color:#aab4c0}.ok{color:#52d58a}</style><h1 class="ok">Google authorization complete</h1><p>Add this value to the Vercel Production environment variable <b>GOOGLE_REFRESH_TOKEN</b>. Do not publish or share it.</p><pre>${esc(d.refresh_token)}</pre><p>Then redeploy the Command Center. The tracker will switch automatically from the public published sheet to private OAuth access.</p>`);
  }catch(e){
    res.status(400).send("<h1>Google OAuth failed</h1><p>"+esc(e.message)+"</p>");
  }
}
