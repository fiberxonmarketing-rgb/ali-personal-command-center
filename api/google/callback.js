export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Content-Security-Policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).send("GET only");
  }
  // Never exchange an authorization code or render OAuth tokens into a browser response.
  return res.status(410).send("Google OAuth callback is disabled. The legacy flow has no secure server-side token store and must not expose refresh tokens in browser output. Use the tracker only after a secure OAuth implementation is deployed.");
}
