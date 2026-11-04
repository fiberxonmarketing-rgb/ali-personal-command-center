const LISTS = {
  today: { id: "1100370000105520", name: "01 — TODAY" },
  week: { id: "1100370000105524", name: "02 — THIS WEEK" },
  waiting: { id: "1100370000105526", name: "03 — WAITING FOR SOMEONE" },
  completed: { id: "1100370000105521", name: "04 — COMPLETED" },
  later: { id: "1100370000105536", name: "05 — LATER" },
  money: { id: "1100370000105525", name: "06 — MONEY CONTROL" },
  career: { id: "1100370000105527", name: "07 — CAREER COMMAND CENTER" }
};

async function getTasks(listId) {
  const url =
    `https://api.clickup.com/api/v2/list/${listId}/task?include_closed=true&subtasks=true&include_markdown_description=true`;

  const response = await fetch(url, {
    headers: {
      Authorization: process.env.CLICKUP_API_TOKEN,
      "Content-Type": "application/json"
    },
    cache: "no-store"
  });

  if (!response.ok) {
    // Do not retain or forward upstream response bodies; they may contain private details.
    throw new Error("ClickUp request failed");
  }

  const data = await response.json();
  return data;
}

export default async function handler(req, res) {
  // Set before every branch so success and error responses are never cached.
  res.setHeader("Cache-Control", "private, no-store, max-age=0");

  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({
        ok: false,
        error: "Method not allowed"
      });
    }

    const accessKey = process.env.COMMAND_CENTER_ACCESS_KEY;

    if (!accessKey) {
      return res.status(500).json({
        ok: false,
        error: "COMMAND_CENTER_ACCESS_KEY is not configured"
      });
    }

    const providedKey = req.headers?.["x-command-center-key"];

    if (!providedKey || providedKey !== accessKey) {
      return res.status(401).json({
        ok: false,
        error: "Unauthorized"
      });
    }

    if (!process.env.CLICKUP_API_TOKEN) {
      return res.status(500).json({
        ok: false,
        error: "CLICKUP_API_TOKEN is missing"
      });
    }

    const entries = await Promise.all(
      Object.entries(LISTS).map(async ([key, list]) => {
        const data = await getTasks(list.id);
        return [
          key,
          {
            id: list.id,
            name: list.name,
            tasks: data.tasks || []
          }
        ];
      })
    );

    return res.status(200).json({
      ok: true,
      service: "ALI Personal Command Center",
      mode: "read-only",
      updatedAt: new Date().toISOString(),
      lists: Object.fromEntries(entries)
    });
  } catch {
    // Keep provider/network details out of the public API response.
    return res.status(502).json({
      ok: false,
      error: "ClickUp request failed. Check the connection and try again."
    });
  }
}
