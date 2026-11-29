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
  const tasks = [];
  for (let page = 0; page < 5; page++) {
    const url = new URL(`https://api.clickup.com/api/v2/list/${listId}/task`);
    url.searchParams.set("include_closed", "true");
    url.searchParams.set("subtasks", "true");
    url.searchParams.set("include_markdown_description", "true");
    url.searchParams.set("page", String(page));

    const response = await fetch(url, {
      headers: {
        Authorization: process.env.CLICKUP_API_TOKEN,
        "Content-Type": "application/json"
      },
      cache: "no-store"
    });

    if (!response.ok) throw new Error("ClickUp request failed");
    const payload = await response.json();
    const batch = Array.isArray(payload.tasks) ? payload.tasks : [];
    tasks.push(...batch);
    if (batch.length < 100) break;
  }
  return tasks;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");

  try {
    if (req.method !== "GET") {
      res.setHeader("Allow", "GET");
      return res.status(405).json({ ok: false, error: "Method not allowed" });
    }

    const accessKey = process.env.COMMAND_CENTER_ACCESS_KEY;
    if (!accessKey) {
      return res.status(503).json({
        ok: false,
        error: "ClickUp connection is not configured on this deployment."
      });
    }

    const suppliedKey = req.headers?.["x-command-center-key"];
    if (typeof suppliedKey !== "string" || suppliedKey.length !== accessKey.length || suppliedKey !== accessKey) {
      return res.status(401).json({ ok: false, error: "Access key not accepted." });
    }

    if (!process.env.CLICKUP_API_TOKEN) {
      return res.status(503).json({
        ok: false,
        error: "ClickUp service credentials are not configured on this deployment."
      });
    }

    const entries = await Promise.all(
      Object.entries(LISTS).map(async ([key, list]) => {
        const tasks = await getTasks(list.id);
        return [key, { id: list.id, name: list.name, tasks }];
      })
    );

    return res.status(200).json({
      ok: true,
      service: "Northstar ClickUp Operations",
      mode: "read-only",
      updatedAt: new Date().toISOString(),
      lists: Object.fromEntries(entries)
    });
  } catch {
    return res.status(502).json({
      ok: false,
      error: "ClickUp could not be reached. Check the connection and try again."
    });
  }
}
