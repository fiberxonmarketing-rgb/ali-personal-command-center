export default async function handler(req, res) {
  try {
    const token = process.env.CLICKUP_API_TOKEN;

    if (!token) {
      return res.status(500).json({
        ok: false,
        error: "CLICKUP_API_TOKEN is not configured"
      });
    }

    const response = await fetch(
      "https://api.clickup.com/api/v2/team",
      {
        method: "GET",
        headers: {
          "Authorization": token,
          "Content-Type": "application/json"
        }
      }
    );

    const data = await response.json();

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: "ClickUp API request failed",
        details: data
      });
    }

    return res.status(200).json({
      ok: true,
      message: "ClickUp connection successful",
      teams: data.teams || []
    });

  } catch (error) {
    return res.status(500).json({
      ok: false,
      error: "Server error",
      details: error.message
    });
  }
}
