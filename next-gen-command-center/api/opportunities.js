export const config = { runtime: "nodejs", maxDuration: 60 };

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const SEARCH_MODEL = process.env.GEMINI_SEARCH_MODEL || "gemini-2.5-flash";
const RATE_LIMIT = 12;
const RATE_WINDOW_MS = 60_000;
const rateBuckets = new Map();
function allowRequest(key) {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= RATE_WINDOW_MS) {
    rateBuckets.set(key, { startedAt: now, count: 1 });
    if (rateBuckets.size > 1000) for (const [k, v] of rateBuckets) if (now - v.startedAt >= RATE_WINDOW_MS) rateBuckets.delete(k);
    return true;
  }
  if (bucket.count >= RATE_LIMIT) return false;
  bucket.count += 1;
  return true;
}
const MAX_TEXT = 30000;

function clean(v, max = 3000) { return String(v ?? "").trim().slice(0, max); }
function jsonFromText(text) {
  const value = String(text || "").trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\s*\`\`\`$/, "");
  const start = value.indexOf("[");
  const end = value.lastIndexOf("]");
  if (start >= 0 && end > start) return JSON.parse(value.slice(start, end + 1));
  const a = value.indexOf("{");
  const b = value.lastIndexOf("}");
  if (a >= 0 && b > a) {
    const obj = JSON.parse(value.slice(a, b + 1));
    if (Array.isArray(obj.opportunities)) return obj.opportunities;
  }
  throw new Error("AI returned an unreadable response. Please try again.");
}

function promptFor({ action, mode, text, query, profile }) {
  const profileText = JSON.stringify(profile || {
    currentStudy: "BBIT at Virtual University of Pakistan",
    semester: "Semester 1 — just started",
    location: "Karachi, Pakistan",
    education: "Intermediate / HSSC Pre-Medical, 45%",
    experience: "Office automation / Clinical Skills Lab Attendant; customer support; digital marketing",
    skills: "MS Word, Excel, PowerPoint, SEO, PPC, lead generation, social media marketing, customer communication",
    preferredRoles: "Office Assistant, Admin Assistant, Data Entry, Customer Support, Receptionist, Junior Digital Marketing, Social Media Assistant, Sales Support, Operations Assistant, student-friendly internships"
  });
  const rules = `You are Northstar's careful opportunity analyst. Candidate profile (JSON): ${profileText}
Never invent facts, requirements, application URLs, dates, source evidence or eligibility. Candidate has Intermediate / Pre-Medical 45%, is in BBIT Semester 1, and is based in Karachi. Treat a degree as not completed. For any listing requiring a degree, license, professional registration, specialist qualification, specific gender, minimum marks or years of experience not established in profile, do not mark eligible. Use "Check requirements" if the advert lacks enough evidence. Use "Not eligible / poor match" only when the provided requirements clearly conflict with the profile. Prefer entry-level/student-compatible work. Scholarship/admission mode must include undergraduate/bachelor's only and exclude Master's/PhD.
Return ONLY a JSON array. Every item must use: opportunity_type (Job, Internship, Undergraduate Scholarship, Undergraduate Admission), designation, company, university, email, phone, application_link, source_url, source_name, deadline, listing_date, suitability (Suitable to pursue, Check requirements, Not eligible / poor match), match_score (0-100), reasons, missing_or_risky_requirements, next_action, source_evidence.
Use empty strings for unknown fields. A score is a prioritization estimate, not a probability. Do not output items outside the selected mode.`;
  if (action === "search") {
    return rules + `
Task: find current real opportunities on the web. Search query: ${clean(query, 1000)}. Search the web and prioritize official employer/university/scholarship pages; third-party boards may be used only when source URLs are clear. Return up to 10 opportunities with original source links and evidence. Don't claim a deadline is current unless the source shows it. Mode: ${mode}. `;
  }
  return rules + `
Task: analyse the following pasted adverts or tabular data. Extract one record per distinct opportunity. Input may be TSV/CSV, spreadsheet rows, or free-form adverts. Preserve supplied contact details and links; normalize escaped URL forms like https:\\/\\/ and https:\\.\\/\\/ into normal URLs. Do not guess missing deadlines. Mode: ${mode}. If mode is "job", return jobs and internships only. If mode is "scholarship", return undergraduate scholarships/admissions only. If mode is "mixed", classify each opportunity and include all relevant types. Input:\\n${clean(text, MAX_TEXT)}`;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("X-Content-Type-Options", "nosniff");
  if (req.method === "GET") {
    if (!process.env.GEMINI_API_KEY) return res.status(503).json({ ok: false, service: "Northstar Opportunity Analyst", geminiConfigured: false, error: "GEMINI_API_KEY is missing from this deployment." });
    if (!/[?&]selfTest=(?:1|search)(?:&|$)/.test(String(req.url || ""))) return res.status(200).json({ ok: true, service: "Northstar Opportunity Analyst", geminiConfigured: true, model: MODEL, diagnostic: "API key is present; use ?selfTest=1 for model JSON output or ?selfTest=search for grounded web search." });
    const clientKey = String(req.headers["x-real-ip"] || req.socket?.remoteAddress || req.headers["x-forwarded-for"] || "unknown").split(",")[0].trim().slice(0, 100);
    if (!allowRequest("selftest:" + clientKey)) return res.status(429).json({ ok: false, error: "Diagnostic rate limit reached. Wait a minute and retry." });
    try {
      const searchTest = String(req.url || "").includes("selfTest=search");
      const selectedModel = searchTest ? SEARCH_MODEL : MODEL;
      const testRequest = {
        contents: [{ role: "user", parts: [{ text: searchTest
          ? "Use Google Search to find the official careers website for Microsoft. Return a brief summary with the source URL."
          : "Return a JSON array containing one object with the key ok and boolean value true. Return JSON only." }] }],
        generationConfig: searchTest ? { temperature: 0 } : { temperature: 0, responseMimeType: "application/json" }
      };
      if (searchTest) testRequest.tools = [{ google_search: {} }];
      const check = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(selectedModel) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
        body: JSON.stringify(testRequest),
        signal: AbortSignal.timeout(20000)
      });
      const result = await check.json().catch(() => ({}));
      if (!check.ok) {
        console.error("Gemini self-test failed", check.status, result?.error?.status || result?.error?.message || "unknown");
        return res.status(502).json({ ok: false, geminiConfigured: true, model: selectedModel, upstreamStatus: check.status, error: check.status === 401 || check.status === 403 ? "Gemini rejected the API key or its permissions." : check.status === 429 ? "Gemini quota or rate limit reached." : check.status === 404 ? "Gemini model was not found; check the configured model name." : check.status === 503 ? "Gemini is temporarily unavailable or the project has no available capacity. Retry shortly; if persistent, check Google AI Studio quota and billing." : "Gemini API returned an error; check model access and server logs." });
      }
      const candidate = result?.candidates?.[0];
      const answer = (candidate?.content?.parts || []).map(p => p.text || "").join("");
      const sources = (candidate?.groundingMetadata?.groundingChunks || []).map(c => c.web).filter(w => w?.uri).length;
      let jsonResponseValid = false;
      if (!searchTest) { try { jsonResponseValid = Array.isArray(jsonFromText(answer)); } catch {} }
      const ok = searchTest ? Boolean(answer) && sources > 0 : jsonResponseValid;
      return res.status(200).json({ ok, geminiConfigured: true, model: selectedModel, geminiResponded: Boolean(answer), jsonResponseValid, webSearchTest: searchTest, groundingSources: sources, diagnostic: searchTest ? (sources ? "Gemini web grounding returned source links." : "Gemini answered but did not return grounding sources.") : (jsonResponseValid ? "Gemini returned parseable JSON." : "Gemini response could not be parsed as a JSON array.") });
    } catch (error) {
      console.error("Gemini self-test network failure", error?.message || error);
      return res.status(502).json({ ok: false, geminiConfigured: true, model: selectedModel, error: error?.name === "TimeoutError" ? "Gemini diagnostic timed out." : "Could not reach Gemini from the server." });
    }
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "POST only" });
  }
  if (!process.env.GEMINI_API_KEY) {
    return res.status(503).json({ ok: false, error: "Gemini is not configured. Add GEMINI_API_KEY in Vercel Environment Variables and redeploy." });
  }
  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    const action = body.action === "search" ? "search" : "analyze";
    const mode = ["mixed", "job", "scholarship"].includes(body.mode) ? body.mode : "mixed";
    const text = clean(body.text, MAX_TEXT);
    const query = clean(body.query, 1000);
    if (action === "analyze" && !text) return res.status(400).json({ ok: false, error: "Paste one or more adverts or a table first." });
    if (action === "search" && !query) return res.status(400).json({ ok: false, error: "Enter a job or scholarship search query first." });

    const selectedModel = action === "search" ? SEARCH_MODEL : MODEL;
    const request = {
      contents: [{ role: "user", parts: [{ text: promptFor({ action, mode, text, query, profile: body.profile }) }] }],
      generationConfig: action === "search" ? { temperature: 0.15 } : { temperature: 0.15, responseMimeType: "application/json" }
    };
    if (action === "search") request.tools = [{ google_search: {} }];
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + encodeURIComponent(MODEL) + ":generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(55000)
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error("Gemini API error", upstream.status, payload?.error?.status || payload?.error?.message || "unknown");
      const status = upstream.status === 429 ? 429 : upstream.status === 503 ? 503 : 502;
      const error = upstream.status === 404 && action === "search"
        ? "The free-tier Gemini search model is not available to this project. Use the built-in free Google Search fallback and analyze pasted listings."
        : upstream.status === 429
          ? "Gemini free-tier quota or rate limit reached. Wait for the quota window to reset before retrying."
          : upstream.status === 503
            ? "Gemini is temporarily unavailable or has no available capacity. Retry later; no opportunity results were generated."
            : upstream.status === 401 || upstream.status === 403
              ? "Gemini rejected the server-side API key or its permissions. Check the key configuration in Google AI Studio and Vercel."
              : "Gemini request failed. Check model access and the server-side configuration.";
      return res.status(status).json({ ok: false, model: selectedModel, upstreamStatus: upstream.status, error });
    }
    const candidate = payload.candidates?.[0];
    const responseText = (candidate?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("\n");
    const opportunities = jsonFromText(responseText);
    const filtered = opportunities.filter(x => x && typeof x === "object").filter(x => {
      const t = String(x.opportunity_type || "").toLowerCase();
      if (mode === "job") return /job|internship/.test(t);
      if (mode === "scholarship") return /undergraduate|bachelor|scholarship|admission/.test(t) && !/master|phd|doctorate/.test(t);
      return true;
    }).slice(0, 20);
    const grounding = candidate?.groundingMetadata;
    const sources = (grounding?.groundingChunks || []).map(c => c.web).filter(w => w?.uri).map(w => ({ title: w.title || "", url: w.uri }));
    return res.status(200).json({ ok: true, action, mode, model: selectedModel, opportunities: filtered, sources, searchedAt: new Date().toISOString() });
  } catch (error) {
    console.error("Opportunity analysis failed", error?.message || error);
    return res.status(502).json({ ok: false, error: error?.name === "TimeoutError" ? "Gemini took too long. Try a smaller input." : (error?.message || "Opportunity analysis failed.") });
  }
}
