export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).send("GET only");
  }
  return res.status(410).send("Google OAuth setup is paused. This legacy endpoint is disabled until a secure server-side token store and one-time OAuth state validation are implemented. No credentials were issued or displayed.");
}
