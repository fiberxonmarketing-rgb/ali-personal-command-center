(() => {
  "use strict";

  if (document.getElementById("page-clickup")) return;

  const KEY_NAME = "northstar_clickup_access_key_session";
  const nav = document.getElementById("nav");
  const content = document.querySelector(".content");
  if (!nav || !content) return;

  const navButton = document.createElement("button");
  navButton.type = "button";
  navButton.dataset.page = "clickup";
  navButton.innerHTML = '<span class="ico">↗</span>ClickUp Operations';
  nav.appendChild(navButton);

  const page = document.createElement("section");
  page.className = "page";
  page.id = "page-clickup";
  page.innerHTML = `
    <div class="pagehead">
      <div class="eyebrow">ALI OPERATIONS · LIVE CLICKUP VIEW</div>
      <h1>ClickUp Operations</h1>
      <p>One read-only view of your existing seven ClickUp lists, alongside Northstar's personal workspace.</p>
    </div>
    <div class="notice">
      ClickUp remains the source of truth for these lists. This page only reads tasks; it cannot create, edit, complete, archive or move ClickUp tasks.
    </div>
    <div class="card" id="clickupConnectionCard">
      <div class="sectionhead">
        <div><h2>Secure connection</h2><p>The access key is held in this browser tab's session storage only.</p></div>
        <span class="tag" id="clickupConnectionState">Not connected</span>
      </div>
      <div class="inlineform">
        <input id="clickupAccessKey" type="password" autocomplete="off" placeholder="Enter Command Center access key" aria-label="Command Center access key">
        <button class="button primary" id="clickupConnect" type="button">Connect</button>
        <button class="button" id="clickupRefresh" type="button">Refresh</button>
        <button class="button" id="clickupDisconnect" type="button">Disconnect</button>
      </div>
      <div id="clickupConnectionMessage" class="footer-note" role="status" aria-live="polite">No key is stored in Northstar's main workspace backup.</div>
    </div>
    <div class="grid metrics" id="clickupMetrics" style="margin-top:16px">
      <div class="card"><div class="metric-top">Total tasks loaded</div><div class="metric-num" id="clickupTotal">—</div><div class="metric-foot">Across seven lists</div></div>
      <div class="card"><div class="metric-top">Active tasks</div><div class="metric-num" id="clickupActive">—</div><div class="metric-foot">Not completed or closed</div></div>
      <div class="card"><div class="metric-top">Overdue tasks</div><div class="metric-num" id="clickupOverdue">—</div><div class="metric-foot">Past due date</div></div>
      <div class="card"><div class="metric-top">Lists connected</div><div class="metric-num" id="clickupListCount">—</div><div class="metric-foot">Today through Career</div></div>
    </div>
    <div class="card" style="margin-top:16px">
      <div class="sectionhead"><div><h2>Task explorer</h2><p id="clickupUpdatedAt">Connect to load your ClickUp records.</p></div><span class="tag">Read only</span></div>
      <div class="toolbar">
        <input class="pill-select" id="clickupSearch" type="search" placeholder="Search task names" aria-label="Search ClickUp tasks">
        <select class="pill-select" id="clickupListFilter" aria-label="Filter ClickUp list">
          <option value="all">All lists</option>
          <option value="today">01 — Today</option><option value="week">02 — This Week</option>
          <option value="waiting">03 — Waiting</option><option value="completed">04 — Completed</option>
          <option value="later">05 — Later</option><option value="money">06 — Money Control</option>
          <option value="career">07 — Career</option>
        </select>
        <select class="pill-select" id="clickupStatusFilter" aria-label="Filter ClickUp status">
          <option value="all">All statuses</option><option value="active">Active only</option><option value="done">Completed / closed</option>
        </select>
      </div>
      <div id="clickupTaskRows" class="panel-list"><div class="empty">Connect to ClickUp to view tasks.</div></div>
    </div>
    <div class="footer-note" style="margin-top:14px">
      Integration note: Northstar's existing local tasks and ClickUp tasks remain separate records. No automatic merge or duplicate task creation is performed. The separate ALI app and its local 7-Day Plan / timetable data are not modified by this view.
    </div>
  `;
  content.appendChild(page);

  const $ = id => document.getElementById(id);
  let snapshot = null;
  let loading = false;

  const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char]);

  const isDone = task => {
    const status = String(task?.status?.status || "").toLowerCase();
    return ["complete", "completed", "closed", "done", "archived"].includes(status);
  };
  const isOverdue = task => {
    const due = Number(task?.due_date || 0);
    return due > 0 && due < Date.now() && !isDone(task);
  };
  const dueLabel = task => {
    const due = Number(task?.due_date || 0);
    if (!due) return "No due date";
    const date = new Date(due);
    if (Number.isNaN(date.getTime())) return "Invalid due date";
    return new Intl.DateTimeFormat("en-PK", {
      timeZone: "Asia/Karachi", day: "numeric", month: "short", year: "numeric"
    }).format(date);
  };
  const allTasks = () => Object.entries(snapshot?.lists || {}).flatMap(([key, list]) =>
    (list.tasks || []).map(task => ({ ...task, __listKey: key, __listName: list.name }))
  );

  function setMessage(message, state = "muted") {
    $("clickupConnectionMessage").textContent = message;
    $("clickupConnectionState").textContent = state === "ok" ? "Connected" : state === "loading" ? "Connecting" : state === "error" ? "Connection issue" : "Not connected";
    $("clickupConnectionState").className = "tag" + (state === "ok" ? " green" : state === "error" ? " red" : "");
  }

  function renderMetrics() {
    const tasks = allTasks();
    $("clickupTotal").textContent = tasks.length.toLocaleString("en-PK");
    $("clickupActive").textContent = tasks.filter(task => !isDone(task)).length.toLocaleString("en-PK");
    $("clickupOverdue").textContent = tasks.filter(isOverdue).length.toLocaleString("en-PK");
    $("clickupListCount").textContent = Object.keys(snapshot?.lists || {}).length.toString();
    const updated = snapshot?.updatedAt ? new Date(snapshot.updatedAt) : null;
    $("clickupUpdatedAt").textContent = updated && !Number.isNaN(updated.getTime())
      ? "Last refreshed " + new Intl.DateTimeFormat("en-PK", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Karachi" }).format(updated) + " PKT"
      : "Connect to load your ClickUp records.";
  }

  function renderTasks() {
    const host = $("clickupTaskRows");
    if (!snapshot) {
      host.innerHTML = '<div class="empty">Connect to ClickUp to view tasks.</div>';
      return;
    }
    const query = $("clickupSearch").value.trim().toLowerCase();
    const listFilter = $("clickupListFilter").value;
    const statusFilter = $("clickupStatusFilter").value;
    const filtered = allTasks().filter(task => {
      if (listFilter !== "all" && task.__listKey !== listFilter) return false;
      if (statusFilter === "active" && isDone(task)) return false;
      if (statusFilter === "done" && !isDone(task)) return false;
      return !query || String(task.name || "").toLowerCase().includes(query);
    });
    if (!filtered.length) {
      host.innerHTML = '<div class="empty">No ClickUp tasks match these filters.</div>';
      return;
    }
    host.innerHTML = filtered.slice(0, 250).map(task => {
      const status = task?.status?.status || "Unknown";
      const priority = task?.priority?.priority || "No priority";
      const done = isDone(task);
      const cls = isOverdue(task) ? " red" : done ? " green" : "";
      return `<div class="listrow">
        <div style="min-width:0;flex:1">
          <div class="listtitle">${escapeHtml(task.name || "Untitled task")}</div>
          <div class="listdesc">${escapeHtml(task.__listName)} · ${escapeHtml(status)} · ${escapeHtml(priority)} · Due: ${escapeHtml(dueLabel(task))}</div>
        </div>
        <span class="tag${cls}">${isOverdue(task) ? "Overdue" : done ? "Completed" : "Active"}</span>
      </div>`;
    }).join("") + (filtered.length > 250 ? '<div class="footer-note">Showing first 250 matching tasks. Narrow your search to see more.</div>' : "");
  }

  async function connect() {
    if (loading) return;
    const key = $("clickupAccessKey").value.trim() || sessionStorage.getItem(KEY_NAME) || "";
    if (!key) {
      setMessage("Enter the Command Center access key first.", "error");
      $("clickupAccessKey").focus();
      return;
    }
    loading = true;
    $("clickupConnect").disabled = true;
    $("clickupRefresh").disabled = true;
    setMessage("Contacting ClickUp through the protected server endpoint…", "loading");
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20000);
      let response;
      try {
        response = await fetch("/api/command-center", {
          method: "GET",
          headers: { "X-Command-Center-Key": key },
          cache: "no-store",
          signal: controller.signal
        });
      } finally {
        clearTimeout(timeout);
      }
      const body = await response.json().catch(() => ({}));
      if (!response.ok || !body.ok || !body.lists) {
        snapshot = null;
        renderMetrics();
        renderTasks();
        const message = body.error || (response.status === 401 ? "Access key not accepted." : "ClickUp connection failed.");
        setMessage(message, "error");
        return;
      }
      sessionStorage.setItem(KEY_NAME, key);
      $("clickupAccessKey").value = key;
      snapshot = body;
      renderMetrics();
      renderTasks();
      setMessage("Connected. ClickUp tasks are displayed read-only; no task changes are sent.", "ok");
    } catch (error) {
      snapshot = null;
      renderMetrics();
      renderTasks();
      setMessage(error?.name === "AbortError" ? "ClickUp request timed out. Try Refresh." : "Could not reach the ClickUp endpoint. Check the deployment and try again.", "error");
    } finally {
      loading = false;
      $("clickupConnect").disabled = false;
      $("clickupRefresh").disabled = false;
    }
  }

  $("clickupConnect").addEventListener("click", connect);
  $("clickupRefresh").addEventListener("click", connect);
  $("clickupDisconnect").addEventListener("click", () => {
    sessionStorage.removeItem(KEY_NAME);
    $("clickupAccessKey").value = "";
    snapshot = null;
    renderMetrics();
    renderTasks();
    setMessage("Disconnected. The session-only access key has been cleared.");
  });
  ["clickupSearch", "clickupListFilter", "clickupStatusFilter"].forEach(id => {
    $(id).addEventListener(id === "clickupSearch" ? "input" : "change", renderTasks);
  });

  const savedKey = sessionStorage.getItem(KEY_NAME);
  if (savedKey) {
    $("clickupAccessKey").value = savedKey;
    setMessage("A key is available for this browser tab. Press Connect or Refresh to load ClickUp.");
  }
  renderMetrics();
  renderTasks();
})();
