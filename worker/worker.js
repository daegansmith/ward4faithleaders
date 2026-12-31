/* ============================================================
   Ward 4 Faith Leaders: Community Hub API (Cloudflare Worker)
   Backed by Cloudflare KV binding: WARD4_HUB
   Secret/text binding: ADMIN_KEY (for /api/moderate)
   Zero secrets stored in source.
   ============================================================ */

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Admin-Key",
  "Access-Control-Max-Age": "86400",
};

const ALLOWED_REACTIONS = new Set([
  "I'm excited!",
  "I went, can't wait for the next one!",
  "Praying with you",
  "Bringing my congregation",
]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...CORS_HEADERS,
    },
  });
}

function cleanText(val, maxLen = 500) {
  if (typeof val !== "string") return "";
  return val
    .replace(/[<>]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function cleanNote(val, maxLen = 500) {
  if (typeof val !== "string") return "";
  return val
    .replace(/[<>]/g, "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLen);
}

function cleanId(val) {
  if (typeof val !== "string") return "general";
  const cleaned = val.toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 80);
  return cleaned || "general";
}

function isValidEmail(val) {
  if (!val) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val);
}

async function readJson(env, key, fallback) {
  try {
    const raw = await env.WARD4_HUB.get(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function writeJson(env, key, value) {
  await env.WARD4_HUB.put(key, JSON.stringify(value));
}

function makeId(prefix) {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

async function md5Hex(str) {
  const data = new TextEncoder().encode(str);
  const hashBuffer = await crypto.subtle.digest("MD5", data);
  return [...new Uint8Array(hashBuffer)]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function syncToMailchimp(env, { email, name = "", org = "", tag = "" }) {
  if (!env.MAILCHIMP_API_KEY || !env.MAILCHIMP_AUDIENCE_ID || !email) return false;
  try {
    const dc = env.MAILCHIMP_DC || env.MAILCHIMP_API_KEY.split("-").pop() || "us21";
    const hash = await md5Hex(email.trim().toLowerCase());
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    const fname = parts[0] || "";
    const lname = parts.slice(1).join(" ");
    const auth = "Basic " + btoa(`anystring:${env.MAILCHIMP_API_KEY}`);
    const base = `https://${dc}.api.mailchimp.com/3.0/lists/${env.MAILCHIMP_AUDIENCE_ID}/members/${hash}`;

    const res = await fetch(base, {
      method: "PUT",
      headers: {
        Authorization: auth,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email_address: email.trim().toLowerCase(),
        status_if_new: "subscribed",
        merge_fields: {
          FNAME: fname,
          LNAME: lname,
        },
      }),
    });

    if (res.ok && tag) {
      await fetch(`${base}/tags`, {
        method: "POST",
        headers: {
          Authorization: auth,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          tags: [{ name: tag, status: "active" }],
        }),
      });
    }
    return res.ok;
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    try {
      // GET /api/hub -> public read only (never returns private emails)
      if (request.method === "GET" && path === "/api/hub") {
        const [rsvps, voices, communityEvents, joinCountRaw, reportCountRaw] = await Promise.all([
          readJson(env, "public:rsvps", {}),
          readJson(env, "public:voices", []),
          readJson(env, "public:communityEvents", []),
          env.WARD4_HUB.get("public:joinCount"),
          env.WARD4_HUB.get("public:reportCount"),
        ]);

        const joinCount = parseInt(joinCountRaw || "0", 10) || 0;
        const reportCount = parseInt(reportCountRaw || "0", 10) || 0;
        return json({
          ok: true,
          rsvps,
          voices: Array.isArray(voices) ? voices : [],
          communityEvents: Array.isArray(communityEvents) ? communityEvents : [],
          joinCount,
          reportCount,
        });
      }

      if (request.method !== "POST") {
        return json({ ok: false, error: "Not found" }, 404);
      }

      let body = {};
      try {
        body = await request.json();
      } catch {
        return json({ ok: false, error: "Invalid JSON payload" }, 400);
      }

      // Honeypot check (bots fill hidden 'website' input)
      if (typeof body.website === "string" && body.website.trim() !== "") {
        return json({ ok: true });
      }

      // POST /api/rsvp
      if (path === "/api/rsvp") {
        const eventId = cleanId(body.eventId);
        const eventTitle = cleanText(body.eventTitle, 140) || "Ward 4 Event";
        const name = cleanText(body.name, 80);
        const org = cleanText(body.org, 100);
        const email = cleanText(body.email, 160).toLowerCase();

        if (!eventId || eventId === "general") {
          return json({ ok: false, error: "Please select a valid event." }, 400);
        }
        if (!name) {
          return json({ ok: false, error: "Please enter your name." }, 400);
        }
        if (email && !isValidEmail(email)) {
          return json({ ok: false, error: "Please enter a valid email address." }, 400);
        }

        const dedupeIdentity = email || name.toLowerCase();
        const dedupeKey = `dedupe:rsvp:${eventId}:${dedupeIdentity}`;
        const existingDedupe = await env.WARD4_HUB.get(dedupeKey);

        const publicRsvps = await readJson(env, "public:rsvps", {});
        const current = publicRsvps[eventId] || { count: 0, attendees: [] };

        if (existingDedupe) {
          return json({
            ok: true,
            eventId,
            count: current.count,
            duplicate: true,
            rsvp: current,
          });
        }

        const createdAt = new Date().toISOString();
        current.count = (Number(current.count) || 0) + 1;
        current.attendees = [
          { name, org, createdAt },
          ...(Array.isArray(current.attendees) ? current.attendees : []),
        ].slice(0, 50);
        publicRsvps[eventId] = current;

        const privateRsvps = await readJson(env, "private:rsvps", []);
        privateRsvps.unshift({
          id: makeId("rsvp"),
          eventId,
          eventTitle,
          name,
          org,
          email,
          createdAt,
        });

        await Promise.all([
          writeJson(env, "public:rsvps", publicRsvps),
          writeJson(env, "private:rsvps", privateRsvps.slice(0, 500)),
          env.WARD4_HUB.put(dedupeKey, "1", { expirationTtl: 600 }),
          email ? syncToMailchimp(env, { email, name, org, tag: "Website RSVP" }) : Promise.resolve(),
        ]);

        return json({
          ok: true,
          eventId,
          count: current.count,
          duplicate: false,
          rsvp: current,
        });
      }

      // POST /api/voices
      if (path === "/api/voices") {
        const eventId = cleanId(body.eventId || "general");
        const eventTitle = cleanText(body.eventTitle, 140) || "Ward 4 Community";
        const reaction = cleanText(body.reaction, 60);
        const name = cleanText(body.name, 80);
        const org = cleanText(body.org, 100);
        const note = cleanNote(body.note, 500);

        if (!ALLOWED_REACTIONS.has(reaction)) {
          return json({ ok: false, error: "Please pick a reaction." }, 400);
        }
        if (!name) {
          return json({ ok: false, error: "Please enter your name." }, 400);
        }
        if (note.length < 2) {
          return json({ ok: false, error: "Please write a short note." }, 400);
        }

        const voice = {
          id: makeId("voice"),
          eventId,
          eventTitle,
          reaction,
          name,
          org,
          note,
          createdAt: new Date().toISOString(),
        };

        const voices = await readJson(env, "public:voices", []);
        const updated = [voice, ...(Array.isArray(voices) ? voices : [])].slice(0, 100);
        await writeJson(env, "public:voices", updated);

        return json({ ok: true, voice, voices: updated });
      }

      // POST /api/community-events
      if (path === "/api/community-events") {
        const title = cleanText(body.title, 120);
        const org = cleanText(body.org, 120);
        const date = cleanText(body.date, 40);
        const time = cleanText(body.time, 80);
        const location = cleanText(body.location, 180);
        const description = cleanNote(body.description, 600);
        const contactName = cleanText(body.contactName, 80);
        const contactEmail = cleanText(body.contactEmail, 160).toLowerCase();

        if (!title || !org || !date || !location) {
          return json(
            { ok: false, error: "Please fill in the event title, congregation or group, date, and location." },
            400
          );
        }
        if (contactEmail && !isValidEmail(contactEmail)) {
          return json({ ok: false, error: "Please enter a valid contact email." }, 400);
        }

        const id = makeId("evt");
        const createdAt = new Date().toISOString();
        const publicEvent = {
          id,
          title,
          org,
          date,
          time,
          location,
          description,
          contactName,
          createdAt,
        };

        const events = await readJson(env, "public:communityEvents", []);
        const updated = [publicEvent, ...(Array.isArray(events) ? events : [])];
        updated.sort((a, b) => String(a.date).localeCompare(String(b.date)));

        const privateEvents = await readJson(env, "private:communityEvents", []);
        privateEvents.unshift({
          ...publicEvent,
          contactEmail,
        });

        await Promise.all([
          writeJson(env, "public:communityEvents", updated.slice(0, 100)),
          writeJson(env, "private:communityEvents", privateEvents.slice(0, 200)),
        ]);

        return json({ ok: true, event: publicEvent, communityEvents: updated.slice(0, 100) });
      }

      // POST /api/join
      if (path === "/api/join") {
        const name = cleanText(body.name, 80);
        const organization = cleanText(body.organization, 120);
        const email = cleanText(body.email, 160).toLowerCase();
        const message = cleanNote(body.message, 800);
        const subscribe = Boolean(body.subscribe);
        const interests = Array.isArray(body.interests)
          ? body.interests.map((x) => cleanText(String(x), 80)).filter(Boolean).slice(0, 8)
          : [];

        if (!name) {
          return json({ ok: false, error: "Please enter your name." }, 400);
        }
        if (!isValidEmail(email)) {
          return json({ ok: false, error: "Please enter a valid email address." }, 400);
        }

        const joins = await readJson(env, "private:joins", []);
        const list = Array.isArray(joins) ? joins : [];
        const alreadyJoined = list.some((entry) => entry.email === email);

        const record = {
          id: makeId("join"),
          name,
          organization,
          email,
          interests,
          message,
          subscribe,
          createdAt: new Date().toISOString(),
        };

        list.unshift(record);
        let joinCount = parseInt((await env.WARD4_HUB.get("public:joinCount")) || "0", 10) || 0;
        if (!alreadyJoined) {
          joinCount += 1;
        }

        await Promise.all([
          writeJson(env, "private:joins", list.slice(0, 1000)),
          env.WARD4_HUB.put("public:joinCount", String(joinCount)),
          subscribe ? syncToMailchimp(env, { email, name, org: organization, tag: "Website Join Us" }) : Promise.resolve(),
        ]);

        return json({ ok: true, joinCount, duplicate: alreadyJoined });
      }

      // POST /api/report -> Community Guide & email updates signup
      if (path === "/api/report") {
        const name = cleanText(body.name, 80);
        const email = cleanText(body.email, 160).toLowerCase();
        const role = cleanText(body.role, 80) || "Ward 4 Neighbor";

        if (!name) {
          return json({ ok: false, error: "Please enter your first name." }, 400);
        }
        if (!isValidEmail(email)) {
          return json({ ok: false, error: "Please enter a valid email address." }, 400);
        }

        const reports = await readJson(env, "private:reports", []);
        const list = Array.isArray(reports) ? reports : [];
        const alreadyRequested = list.some((entry) => entry.email === email);

        const record = {
          id: makeId("rep"),
          name,
          email,
          role,
          createdAt: new Date().toISOString(),
        };

        list.unshift(record);
        let reportCount = parseInt((await env.WARD4_HUB.get("public:reportCount")) || "0", 10) || 0;
        if (!alreadyRequested) {
          reportCount += 1;
        }

        await Promise.all([
          writeJson(env, "private:reports", list.slice(0, 1000)),
          env.WARD4_HUB.put("public:reportCount", String(reportCount)),
          syncToMailchimp(env, { email, name, tag: "Community Guide" }),
        ]);

        return json({
          ok: true,
          reportCount,
          duplicate: alreadyRequested,
          downloadUrl: "/assets/docs/Ward-4-Faith-Leaders-Guide.pdf",
          readUrl: "/report/read/",
        });
      }

      // POST /api/moderate (requires X-Admin-Key)
      if (path === "/api/moderate") {
        const key = request.headers.get("X-Admin-Key") || "";
        if (!env.ADMIN_KEY || key !== env.ADMIN_KEY) {
          return json({ ok: false, error: "Unauthorized" }, 401);
        }

        const action = cleanText(body.action, 40);
        const targetId = cleanText(body.id, 80);

        if (action === "delete_voice" && targetId) {
          const voices = await readJson(env, "public:voices", []);
          const next = (Array.isArray(voices) ? voices : []).filter((v) => v.id !== targetId);
          await writeJson(env, "public:voices", next);
          return json({ ok: true, remaining: next.length });
        }

        if (action === "delete_event" && targetId) {
          const events = await readJson(env, "public:communityEvents", []);
          const next = (Array.isArray(events) ? events : []).filter((e) => e.id !== targetId);
          await writeJson(env, "public:communityEvents", next);
          return json({ ok: true, remaining: next.length });
        }

        if (action === "reset_test") {
          const [rsvps, voices, events, privRsvps, privEvents, privJoins, privReports] = await Promise.all([
            readJson(env, "public:rsvps", {}),
            readJson(env, "public:voices", []),
            readJson(env, "public:communityEvents", []),
            readJson(env, "private:rsvps", []),
            readJson(env, "private:communityEvents", []),
            readJson(env, "private:joins", []),
            readJson(env, "private:reports", []),
          ]);

          const testEmail = "test@ward4faithleaders.com";
          const nextVoices = (Array.isArray(voices) ? voices : []).filter(
            (v) => !String(v.name || "").startsWith("[TEST]")
          );
          const nextEvents = (Array.isArray(events) ? events : []).filter(
            (e) => !String(e.title || "").startsWith("[TEST]")
          );
          const nextPrivRsvps = (Array.isArray(privRsvps) ? privRsvps : []).filter(
            (r) => r.email !== testEmail && !String(r.name || "").startsWith("[TEST]")
          );
          const nextPrivEvents = (Array.isArray(privEvents) ? privEvents : []).filter(
            (e) => e.contactEmail !== testEmail && !String(e.title || "").startsWith("[TEST]")
          );
          const nextPrivJoins = (Array.isArray(privJoins) ? privJoins : []).filter(
            (j) => j.email !== testEmail && !String(j.name || "").startsWith("[TEST]")
          );
          const nextPrivReports = (Array.isArray(privReports) ? privReports : []).filter(
            (r) => r.email !== testEmail && !String(r.name || "").startsWith("[TEST]")
          );

          const nextRsvps = {};
          for (const [eid, entry] of Object.entries(rsvps || {})) {
            const origAttendees = Array.isArray(entry.attendees) ? entry.attendees : [];
            const filtered = origAttendees.filter((a) => !String(a.name || "").startsWith("[TEST]"));
            const removed = origAttendees.length - filtered.length;
            const newCount = Math.max(0, (Number(entry.count) || 0) - removed);
            if (newCount > 0 || filtered.length > 0) {
              nextRsvps[eid] = { count: newCount, attendees: filtered };
            }
          }

          const removedJoins = (Array.isArray(privJoins) ? privJoins.length : 0) - nextPrivJoins.length;
          const prevJoinCount = parseInt((await env.WARD4_HUB.get("public:joinCount")) || "0", 10) || 0;
          const nextJoinCount = Math.max(0, prevJoinCount - removedJoins);

          const removedReports = (Array.isArray(privReports) ? privReports.length : 0) - nextPrivReports.length;
          const prevReportCount = parseInt((await env.WARD4_HUB.get("public:reportCount")) || "0", 10) || 0;
          const nextReportCount = Math.max(0, prevReportCount - removedReports);

          await Promise.all([
            writeJson(env, "public:rsvps", nextRsvps),
            writeJson(env, "public:voices", nextVoices),
            writeJson(env, "public:communityEvents", nextEvents),
            writeJson(env, "private:rsvps", nextPrivRsvps),
            writeJson(env, "private:communityEvents", nextPrivEvents),
            writeJson(env, "private:joins", nextPrivJoins),
            writeJson(env, "private:reports", nextPrivReports),
            env.WARD4_HUB.put("public:joinCount", String(nextJoinCount)),
            env.WARD4_HUB.put("public:reportCount", String(nextReportCount)),
          ]);

          return json({
            ok: true,
            cleaned: {
              voices: nextVoices.length,
              events: nextEvents.length,
              rsvps: nextRsvps,
              joinCount: nextJoinCount,
              reportCount: nextReportCount,
            },
          });
        }

        return json({ ok: false, error: "Unknown moderation action" }, 400);
      }

      return json({ ok: false, error: "Not found" }, 404);
    } catch (err) {
      return json({ ok: false, error: "Server error", detail: String(err?.message || err) }, 500);
    }
  },
};
