export const config = { runtime: "nodejs" };

// Private tracker data must stay unavailable until the dashboard can authorize
// requests with a verified user session. A browser-held shared key is not a
// substitute for session-based authorization.
export default async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "GET only" });
  }

  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  return res.status(503).json({
    ok: false,
    error: "Private tracker temporarily disabled until verified user-session authorization is available.",
  });
}
