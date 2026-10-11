export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const expectedKey = process.env.COMMAND_CENTER_ACCESS_KEY;
  const providedKey = req.headers["x-command-center-key"];
  if (!expectedKey || !providedKey || providedKey !== expectedKey) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  const token = process.env.CLICKUP_API_TOKEN;
  if (!token) {
    return res.status(500).json({ ok: false, error: "ClickUp is not configured" });
  }

  try {
    const response = await fetch("https://api.clickup.com/api/v2/team", {
      method: "GET",
      headers: { Authorization: token, "Content-Type": "application/json" },
      cache: "no-store"
    });

    res.setHeader("Cache-Control", "private, no-store, max-age=0");
    if (!response.ok) {
      return res.status(502).json({ ok: false, error: "ClickUp connection check failed" });
    }

    return res.status(200).json({
      ok: true,
      service: "ALI Personal Command Center",
      connected: true,
      message: "ClickUp connection successful"
    });
  } catch {
    return res.status(502).json({ ok: false, error: "ClickUp connection check failed" });
  }
}
