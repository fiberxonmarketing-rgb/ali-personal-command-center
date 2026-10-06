import crypto from "node:crypto";

export const config = { runtime: "nodejs" };

const SCOPES = "https://www.googleapis.com/auth/spreadsheets.readonly";
const DEFAULT_REDIRECT = "https://ali-personal-command-center-seven.vercel.app/api/google/callback";

function redirectUri(){
  return process.env.GOOGLE_REDIRECT_URI || DEFAULT_REDIRECT;
}
function sign(value){
  return crypto.createHmac("sha256", process.env.GOOGLE_OAUTH_STATE_SECRET || process.env.GOOGLE_CLIENT_SECRET || "change-me").update(value).digest("hex");
}

export default async function handler(req,res){
  if(req.method!=="GET"){res.status(405).send("GET only");return;}
  if(!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET){
    res.status(500).send("Google OAuth is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in Vercel.");
    return;
  }
  const payload=Date.now().toString();
  const state=Buffer.from(payload+"."+sign(payload)).toString("base64url");
  const u=new URL("https://accounts.google.com/o/oauth2/v2/auth");
  u.searchParams.set("client_id",process.env.GOOGLE_CLIENT_ID);
  u.searchParams.set("redirect_uri",redirectUri());
  u.searchParams.set("response_type","code");
  u.searchParams.set("scope",SCOPES);
  u.searchParams.set("access_type","offline");
  u.searchParams.set("prompt","consent");
  u.searchParams.set("include_granted_scopes","true");
  u.searchParams.set("state",state);
  res.writeHead(302,{Location:u.toString()});
  res.end();
}
