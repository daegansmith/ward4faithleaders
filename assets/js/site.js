/* ============================================================
   Ward 4 Faith Leaders: Living Community Hub JavaScript
   Handles mobile menu, image lightbox, calendar downloads,
   live RSVPs, Community Voices check-ins, Partner Events,
   and Join Us hand-raise submissions via Cloudflare Worker.
   ============================================================ */

const HUB_API = "https://ward4-hub-api.daegansmith.workers.dev";

const hubState = {
  rsvps: {},
  voices: [],
  communityEvents: [],
  joinCount: 0,
  loaded: false,
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function formatShortDate(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return String(iso);
  }
}

function parseYmd(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!m) return null;
  const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const idx = parseInt(m[2], 10) - 1;
  return {
    year: m[1],
    month: monthNames[idx] || m[2],
    day: m[3],
  };
}

function toIcsUtc(dateStr) {
  return String(dateStr || "").replace(/[-:]/g, "").slice(0, 15);
}

function buildGoogleCalendarUrl(ev) {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title || "Ward 4 Faith Leaders Event",
    dates: `${toIcsUtc(ev.start)}/${toIcsUtc(ev.end)}`,
    details: ev.details || "Hosted by Ward 4 Faith Leaders (Clergy United for Peace). More info at https://ward4faithleaders.com",
    location: ev.location || "Ward 4, Washington, DC",
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function downloadIcsFile(ev) {
  const escapeIcs = (str) =>
    String(str || "")
      .replace(/\\/g, "\\\\")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,")
      .replace(/\n/g, "\\n");

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Ward 4 Faith Leaders//Community Hub//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${ev.id || Date.now()}@ward4faithleaders.com`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").split(".")[0]}Z`,
    `DTSTART;TZID=America/New_York:${toIcsUtc(ev.start)}`,
    `DTEND;TZID=America/New_York:${toIcsUtc(ev.end)}`,
    `SUMMARY:${escapeIcs(ev.title)}`,
    `LOCATION:${escapeIcs(ev.location)}`,
    `DESCRIPTION:${escapeIcs(ev.details)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(ev.id || "ward4-event").replace(/[^a-z0-9_-]/gi, "-")}.ics`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function setStatus(box, message, isError = false) {
  if (!box) return;
  box.textContent = message;
  box.classList.toggle("is-error", isError);
  box.classList.add("is-visible");
}

function renderRsvpBadges() {
  document.querySelectorAll("[data-rsvp-count]").forEach((badge) => {
    const eid = badge.getAttribute("data-rsvp-count");
    const entry = hubState.rsvps[eid];
    const count = entry ? Number(entry.count) || 0 : 0;
    if (count > 0) {
      badge.textContent = count === 1 ? "1 neighbor going" : `${count} neighbors going`;
      badge.hidden = false;
    } else {
      badge.textContent = "";
      badge.hidden = true;
    }
  });
}

function renderVoices() {
  document.querySelectorAll("[data-voices-feed]").forEach((container) => {
    const filterEvent = container.getAttribute("data-filter-event") || "";
    const maxItems = parseInt(container.getAttribute("data-max-items") || "20", 10) || 20;

    let items = hubState.voices;
    if (filterEvent) {
      items = items.filter((v) => v.eventId === filterEvent);
    }
    items = items.slice(0, maxItems);

    container.innerHTML = "";
    if (items.length === 0) {
      const empty = el("div", "empty-hub-card");
      empty.appendChild(
        el(
          "h3",
          "",
          filterEvent
            ? "Be the first neighbor to share a note for this event"
            : "Be the first neighbor to share your voice here"
        )
      );
      empty.appendChild(
        el(
          "p",
          "mb-0 small-note",
          "Post an excitement note before an event or a quick recap right after so neighbors and supporters can see Ward 4 coming together."
        )
      );
      container.appendChild(empty);
      return;
    }

    items.forEach((voice) => {
      const card = el("article", "voice-card");
      const head = el("div", "voice-card-head");
      head.appendChild(el("span", "reaction-badge", voice.reaction || "I'm excited!"));
      if (voice.eventTitle && !filterEvent) {
        head.appendChild(el("span", "voice-event-tag", voice.eventTitle));
      }
      card.appendChild(head);
      card.appendChild(el("p", "voice-note", voice.note));

      const author = el("p", "voice-author");
      const strong = el("strong", "", voice.name || "Ward 4 Neighbor");
      author.appendChild(strong);
      if (voice.org) {
        author.appendChild(document.createTextNode(` | ${voice.org}`));
      }
      if (voice.createdAt) {
        author.appendChild(document.createTextNode(` | ${formatShortDate(voice.createdAt)}`));
      }
      card.appendChild(author);
      container.appendChild(card);
    });
  });
}

function renderCommunityEvents() {
  document.querySelectorAll("[data-community-events]").forEach((container) => {
    const maxItems = parseInt(container.getAttribute("data-max-items") || "50", 10) || 50;
    const items = hubState.communityEvents.slice(0, maxItems);

    container.innerHTML = "";
    if (items.length === 0) {
      const empty = el("div", "empty-hub-card");
      empty.appendChild(el("h3", "", "Share your congregation's next peace walk, meal, or youth night"));
      empty.appendChild(
        el(
          "p",
          "small-note mb-2",
          "Partner congregations and neighborhood groups can add events straight to this Ward 4 hub so the whole community sees where to show up next."
        )
      );
      const cta = el("a", "btn btn-primary btn--sm", "Post Your Congregation or Community Event");
      cta.href = "/events/#submit-event";
      empty.appendChild(cta);
      container.appendChild(empty);
      return;
    }

    items.forEach((evt) => {
      const card = el("article", "event-card event-card--community");
      const badge = el("div", "event-date-badge");
      const parsed = parseYmd(evt.date);
      if (parsed) {
        badge.appendChild(el("span", "month", parsed.month));
        badge.appendChild(el("span", "day", parsed.day));
        badge.appendChild(el("span", "year", parsed.year));
      } else {
        badge.appendChild(el("span", "month", "Date"));
        badge.appendChild(el("span", "year", evt.date || "TBD"));
      }
      card.appendChild(badge);

      const body = el("div");
      body.appendChild(el("span", "partner-tag", `Partner Event | ${evt.org}`));
      const h3 = el("h3", "mt-0 mb-0", evt.title);
      body.appendChild(h3);

      const metaParts = [];
      if (evt.time) metaParts.push(evt.time);
      if (evt.location) metaParts.push(evt.location);
      if (metaParts.length > 0) {
        body.appendChild(el("p", "event-meta", metaParts.join(" | ")));
      }
      if (evt.description) {
        body.appendChild(el("p", "mb-0 mt-1", evt.description));
      }

      const actions = el("div", "event-actions-row");
      const rsvpBtn = el("button", "btn btn-gold btn--sm", "Count Me In");
      rsvpBtn.type = "button";
      rsvpBtn.setAttribute("data-open-rsvp", "");
      rsvpBtn.setAttribute("data-event-id", evt.id);
      rsvpBtn.setAttribute("data-event-title", evt.title);
      actions.appendChild(rsvpBtn);

      const countPill = el("span", "rsvp-count-pill");
      countPill.setAttribute("data-rsvp-count", evt.id);
      countPill.hidden = true;
      actions.appendChild(countPill);

      body.appendChild(actions);
      card.appendChild(body);
      container.appendChild(card);
    });

    renderRsvpBadges();
  });
}

function renderJoinCount() {
  document.querySelectorAll("[data-join-count]").forEach((node) => {
    const n = Number(hubState.joinCount) || 0;
    if (n > 0) {
      node.textContent = n === 1 ? "1 neighbor already raised a hand here" : `${n} neighbors already raised a hand here`;
      node.hidden = false;
    } else {
      node.hidden = true;
    }
  });
}

async function fetchHubData() {
  try {
    const resp = await fetch(`${HUB_API}/api/hub`, { method: "GET" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    if (data && data.ok) {
      hubState.rsvps = data.rsvps || {};
      hubState.voices = Array.isArray(data.voices) ? data.voices : [];
      hubState.communityEvents = Array.isArray(data.communityEvents) ? data.communityEvents : [];
      hubState.joinCount = Number(data.joinCount) || 0;
      hubState.loaded = true;
    }
  } catch {
    // Graceful fallback: keep static content intact even if API is unreachable.
  }
  renderRsvpBadges();
  renderVoices();
  renderCommunityEvents();
  renderJoinCount();
}

function ensureRsvpModal() {
  let modal = document.querySelector("[data-rsvp-modal]");
  if (modal) return modal;

  modal = document.createElement("div");
  modal.className = "modal";
  modal.setAttribute("data-rsvp-modal", "");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-modal", "true");
  modal.setAttribute("aria-labelledby", "rsvp-modal-title");
  modal.innerHTML = `
    <div class="modal-card">
      <button type="button" class="modal-close" aria-label="Close RSVP form" data-rsvp-close>&times;</button>
      <span class="section-kicker">Event RSVP</span>
      <h2 id="rsvp-modal-title" class="mb-1" style="font-size: 1.38rem;">Save Your Spot</h2>
      <p class="small-note mb-2" data-rsvp-event-label></p>
      <form data-rsvp-form>
        <input type="hidden" name="eventId" data-rsvp-event-id>
        <input type="hidden" name="eventTitle" data-rsvp-event-title>
        <div class="hp-field" aria-hidden="true">
          <label>Leave blank<input type="text" name="website" tabindex="-1" autocomplete="off"></label>
        </div>
        <div class="form-group">
          <label for="rsvp-name">Your Name</label>
          <input id="rsvp-name" name="name" type="text" required placeholder="First and last name">
        </div>
        <div class="form-group">
          <label for="rsvp-org">Congregation or Neighborhood (optional)</label>
          <input id="rsvp-org" name="org" type="text" placeholder="Congregation or Ward 4 block">
        </div>
        <div class="form-group">
          <label for="rsvp-email">Email for updates (optional)</label>
          <input id="rsvp-email" name="email" type="email" placeholder="you@example.com">
        </div>
        <button type="submit" class="btn btn-gold" style="width: 100%;">Yes, Count Me In</button>
      </form>
      <div class="form-status" data-rsvp-status role="status" aria-live="polite"></div>
    </div>
  `;
  document.body.appendChild(modal);

  const close = () => {
    modal.classList.remove("is-open");
    document.body.style.overflow = "";
  };

  modal.querySelector("[data-rsvp-close]").addEventListener("click", close);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) close();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && modal.classList.contains("is-open")) close();
  });

  const form = modal.querySelector("[data-rsvp-form]");
  const statusBox = modal.querySelector("[data-rsvp-status]");

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!form.reportValidity()) return;

    const btn = form.querySelector('button[type="submit"]');
    const origText = btn.textContent;
    btn.disabled = true;
    btn.textContent = "Saving your RSVP...";

    const payload = {
      eventId: form.querySelector("[data-rsvp-event-id]").value,
      eventTitle: form.querySelector("[data-rsvp-event-title]").value,
      name: form.querySelector("#rsvp-name").value.trim(),
      org: form.querySelector("#rsvp-org").value.trim(),
      email: form.querySelector("#rsvp-email").value.trim(),
      website: form.querySelector('input[name="website"]').value,
    };

    try {
      const resp = await fetch(`${HUB_API}/api/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        throw new Error(data.error || "Could not save your RSVP right now.");
      }

      hubState.rsvps[payload.eventId] = data.rsvp || { count: data.count || 1, attendees: [] };
      renderRsvpBadges();
      setStatus(
        statusBox,
        data.duplicate
          ? `We already have you down for ${payload.eventTitle}. We are glad you are coming!`
          : `You are in for ${payload.eventTitle}! Bring a friend or neighbor along if you can.`
      );
      form.reset();
    } catch (err) {
      setStatus(statusBox, `${err.message} You can also email info@ward4faithleaders.com.`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = origText;
    }
  });

  return modal;
}

document.addEventListener("DOMContentLoaded", () => {
  // 1. Mobile navigation toggle
  const navToggle = document.querySelector("[data-nav-toggle]");
  const navMenu = document.querySelector("[data-nav-menu]");
  if (navToggle && navMenu) {
    navToggle.addEventListener("click", () => {
      const isOpen = navMenu.classList.toggle("is-open");
      navToggle.setAttribute("aria-expanded", String(isOpen));
    });

    document.addEventListener("click", (event) => {
      if (
        navMenu.classList.contains("is-open") &&
        !navMenu.contains(event.target) &&
        !navToggle.contains(event.target)
      ) {
        navMenu.classList.remove("is-open");
        navToggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  // 2. Accessible image lightbox for flyers & photo galleries
  const triggers = document.querySelectorAll("[data-lightbox]");
  if (triggers.length > 0) {
    const lightbox = document.createElement("div");
    lightbox.className = "lightbox";
    lightbox.setAttribute("role", "dialog");
    lightbox.setAttribute("aria-modal", "true");
    lightbox.setAttribute("aria-label", "Expanded image view");
    lightbox.innerHTML = `
      <button type="button" class="lightbox-close" aria-label="Close image view">&times;</button>
      <div class="lightbox-inner">
        <img class="lightbox-img" src="" alt="" />
        <p class="lightbox-caption"></p>
      </div>
    `;
    document.body.appendChild(lightbox);

    const imgEl = lightbox.querySelector(".lightbox-img");
    const capEl = lightbox.querySelector(".lightbox-caption");
    const closeBtn = lightbox.querySelector(".lightbox-close");
    let lastFocused = null;

    const closeLightbox = () => {
      lightbox.classList.remove("is-open");
      document.body.style.overflow = "";
      imgEl.src = "";
      if (lastFocused) lastFocused.focus();
    };

    triggers.forEach((btn) => {
      btn.addEventListener("click", () => {
        lastFocused = btn;
        const src = btn.getAttribute("data-src") || btn.querySelector("img")?.src || "";
        const alt = btn.getAttribute("data-alt") || btn.querySelector("img")?.alt || "";
        const caption = btn.getAttribute("data-caption") || alt;
        imgEl.src = src;
        imgEl.alt = alt;
        capEl.textContent = caption;
        lightbox.classList.add("is-open");
        document.body.style.overflow = "hidden";
        closeBtn.focus();
      });
    });

    closeBtn.addEventListener("click", closeLightbox);
    lightbox.addEventListener("click", (event) => {
      if (event.target === lightbox) closeLightbox();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && lightbox.classList.contains("is-open")) {
        closeLightbox();
      }
    });
  }

  // 3. Calendar links (Google Calendar + .ics download)
  document.querySelectorAll("[data-gcal]").forEach((link) => {
    link.href = buildGoogleCalendarUrl({
      title: link.getAttribute("data-title"),
      start: link.getAttribute("data-start"),
      end: link.getAttribute("data-end"),
      location: link.getAttribute("data-location"),
      details: link.getAttribute("data-details"),
    });
  });

  document.body.addEventListener("click", (event) => {
    const icsBtn = event.target.closest("[data-ics]");
    if (icsBtn) {
      downloadIcsFile({
        id: icsBtn.getAttribute("data-id"),
        title: icsBtn.getAttribute("data-title"),
        start: icsBtn.getAttribute("data-start"),
        end: icsBtn.getAttribute("data-end"),
        location: icsBtn.getAttribute("data-location"),
        details: icsBtn.getAttribute("data-details"),
      });
      return;
    }

    const rsvpBtn = event.target.closest("[data-open-rsvp]");
    if (rsvpBtn) {
      const modal = ensureRsvpModal();
      const eid = rsvpBtn.getAttribute("data-event-id") || "";
      const etitle = rsvpBtn.getAttribute("data-event-title") || "Ward 4 Event";
      modal.querySelector("[data-rsvp-event-id]").value = eid;
      modal.querySelector("[data-rsvp-event-title]").value = etitle;
      modal.querySelector("[data-rsvp-event-label]").textContent = etitle;
      const statusBox = modal.querySelector("[data-rsvp-status]");
      statusBox.classList.remove("is-visible", "is-error");
      modal.classList.add("is-open");
      document.body.style.overflow = "hidden";
      modal.querySelector("#rsvp-name").focus();
    }
  });

  // 4. Community Voices composer
  document.querySelectorAll("[data-voice-form]").forEach((form) => {
    const statusBox = form.parentElement.querySelector("[data-voice-status]");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const btn = form.querySelector('button[type="submit"]');
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Posting...";

      const reactionEl = form.querySelector('input[name="reaction"]:checked');
      const selectEl = form.querySelector('select[name="eventSelect"]');
      let eventId = form.getAttribute("data-event-id") || "general";
      let eventTitle = form.getAttribute("data-event-title") || "Ward 4 Community";
      if (selectEl) {
        const opt = selectEl.options[selectEl.selectedIndex];
        eventId = selectEl.value;
        eventTitle = opt ? opt.textContent : eventTitle;
      }

      const payload = {
        eventId,
        eventTitle,
        reaction: reactionEl ? reactionEl.value : "I'm excited!",
        name: form.querySelector('[name="name"]').value.trim(),
        org: form.querySelector('[name="org"]').value.trim(),
        note: form.querySelector('[name="note"]').value.trim(),
        website: form.querySelector('[name="website"]').value,
      };

      try {
        const resp = await fetch(`${HUB_API}/api/voices`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || "Could not post your note right now.");
        }
        hubState.voices = Array.isArray(data.voices) ? data.voices : [data.voice, ...hubState.voices];
        renderVoices();
        form.reset();
        const firstRadio = form.querySelector('input[name="reaction"]');
        if (firstRadio) firstRadio.checked = true;
        setStatus(statusBox, "Posted! Thank you for lifting up Ward 4.");
      } catch (err) {
        setStatus(statusBox, `${err.message} Please try again in a moment.`, true);
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });

  // 5. Partner / Congregation Event submission form
  const eventForm = document.querySelector("[data-community-event-form]");
  if (eventForm) {
    const statusBox = eventForm.parentElement.querySelector("[data-event-form-status]");
    eventForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!eventForm.reportValidity()) return;

      const btn = eventForm.querySelector('button[type="submit"]');
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Publishing event...";

      const payload = {
        title: eventForm.querySelector('[name="title"]').value.trim(),
        org: eventForm.querySelector('[name="org"]').value.trim(),
        date: eventForm.querySelector('[name="date"]').value.trim(),
        time: eventForm.querySelector('[name="time"]').value.trim(),
        location: eventForm.querySelector('[name="location"]').value.trim(),
        description: eventForm.querySelector('[name="description"]').value.trim(),
        contactName: eventForm.querySelector('[name="contactName"]').value.trim(),
        contactEmail: eventForm.querySelector('[name="contactEmail"]').value.trim(),
        website: eventForm.querySelector('[name="website"]').value,
      };

      try {
        const resp = await fetch(`${HUB_API}/api/community-events`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || "Could not post your event right now.");
        }
        hubState.communityEvents = Array.isArray(data.communityEvents)
          ? data.communityEvents
          : [data.event, ...hubState.communityEvents];
        renderCommunityEvents();
        eventForm.reset();
        setStatus(statusBox, "Your event is now live on the Ward 4 community hub!");
      } catch (err) {
        setStatus(statusBox, `${err.message} You can also email info@ward4faithleaders.com.`, true);
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  }

  // 6. Join Us live hand-raise form (with mailto fallback)
  const joinForm = document.querySelector("[data-join-form]");
  if (joinForm) {
    const statusBox = document.querySelector("[data-form-status]");
    joinForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!joinForm.reportValidity()) return;

      const btn = joinForm.querySelector('button[type="submit"]');
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Saving...";

      const name = joinForm.querySelector("#name").value.trim();
      const organization = joinForm.querySelector("#organization").value.trim();
      const email = joinForm.querySelector("#email").value.trim();
      const message = joinForm.querySelector("#message").value.trim();
      const subscribe = joinForm.querySelector("#subscribe").checked;
      const interests = Array.from(joinForm.querySelectorAll('input[name="interests"]:checked')).map(
        (box) => box.value
      );
      const website = joinForm.querySelector('input[name="website"]').value;

      try {
        const resp = await fetch(`${HUB_API}/api/join`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, organization, email, interests, message, subscribe, website }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || "Could not submit right now.");
        }
        hubState.joinCount = Number(data.joinCount) || hubState.joinCount + 1;
        renderJoinCount();
        joinForm.reset();
        const subBox = joinForm.querySelector("#subscribe");
        if (subBox) subBox.checked = true;

        statusBox.innerHTML = "";
        statusBox.classList.remove("is-error");
        statusBox.appendChild(el("strong", "", `You are in, ${name}! We are glad you are here.`));
        statusBox.appendChild(document.createElement("br"));
        statusBox.appendChild(
          document.createTextNode(
            "You will hear from us about upcoming walks, Peace Camp, and neighborhood gatherings across Ward 4."
          )
        );
        const actions = el("div", "inline-actions");
        const evLink = el("a", "btn btn-primary btn--sm", "RSVP for an Event");
        evLink.href = "/events/";
        const voiceLink = el("a", "btn btn-outline btn--sm", "Share a Note on the Hub");
        voiceLink.href = "/#community-voices";
        actions.appendChild(evLink);
        actions.appendChild(voiceLink);
        statusBox.appendChild(actions);
        statusBox.classList.add("is-visible");
      } catch {
        const subject = `Ward 4 Faith Leaders: ${name}`;
        const bodyLines = [
          `Name: ${name}`,
          `Congregation or Neighborhood: ${organization || "(Not provided)"}`,
          `Email Address: ${email}`,
          `Interests: ${interests.join(", ") || "(General)"}`,
          `Future event updates: ${subscribe ? "Yes" : "No"}`,
          "",
          message || "(No message provided)",
        ];
        const mailtoUrl =
          `mailto:info@ward4faithleaders.com?subject=${encodeURIComponent(subject)}` +
          `&body=${encodeURIComponent(bodyLines.join("\n"))}`;
        window.location.href = mailtoUrl;
        setStatus(
          statusBox,
          "We opened a ready-to-send email to info@ward4faithleaders.com so your message still gets through right away."
        );
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  }

  // 6b. Community Guide email signup handler (with direct PDF fallback)
  document.querySelectorAll("[data-report-form]").forEach((form) => {
    const statusBox = form.parentElement.querySelector("[data-report-status]");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!form.reportValidity()) return;

      const btn = form.querySelector('button[type="submit"]');
      const origText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Preparing your guide...";

      const name = form.querySelector('[name="name"]').value.trim();
      const email = form.querySelector('[name="email"]').value.trim();
      const roleEl = form.querySelector('[name="role"]');
      const role = roleEl ? roleEl.value : "Ward 4 Neighbor";
      const website = form.querySelector('[name="website"]').value;

      const showLinks = (downloadUrl, readUrl, firstName) => {
        statusBox.innerHTML = "";
        statusBox.classList.remove("is-error");
        statusBox.appendChild(el("strong", "", `Here is the Ward 4 Faith Leaders Guide, ${firstName}.`));
        statusBox.appendChild(document.createElement("br"));
        statusBox.appendChild(
          document.createTextNode("Read it online now, or download the printable PDF to keep and share.")
        );
        const actions = el("div", "inline-actions");
        const pdfLink = el("a", "btn btn-gold btn--sm", "Download Printable PDF");
        pdfLink.href = downloadUrl;
        pdfLink.target = "_blank";
        pdfLink.rel = "noopener noreferrer";
        const readLink = el("a", "btn btn-primary btn--sm", "Read Online Now");
        readLink.href = readUrl;
        actions.appendChild(pdfLink);
        actions.appendChild(readLink);
        statusBox.appendChild(actions);
        statusBox.classList.add("is-visible");
      };

      try {
        const resp = await fetch(`${HUB_API}/api/report`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, role, website }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.ok) {
          throw new Error(data.error || "Could not save your signup right now.");
        }
        form.reset();
        showLinks(
          data.downloadUrl || "/assets/docs/Ward-4-Faith-Leaders-Guide.pdf",
          data.readUrl || "/report/read/",
          name
        );
      } catch {
        showLinks("/assets/docs/Ward-4-Faith-Leaders-Guide.pdf", "/report/read/", name || "friend");
      } finally {
        btn.disabled = false;
        btn.textContent = origText;
      }
    });
  });

  // 7. Copy email helper buttons
  document.querySelectorAll("[data-copy-email]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const email = btn.getAttribute("data-copy-email");
      if (!email) return;
      try {
        await navigator.clipboard.writeText(email);
        const orig = btn.textContent;
        btn.textContent = "Copied!";
        setTimeout(() => {
          btn.textContent = orig;
        }, 2000);
      } catch {
        window.prompt("Copy email address:", email);
      }
    });
  });

  // 8. Auto-update copyright year
  const yearEl = document.querySelector("[data-year]");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }

  // 9. Hydrate live hub data if any hub elements exist on this page
  if (
    document.querySelector("[data-rsvp-count]") ||
    document.querySelector("[data-voices-feed]") ||
    document.querySelector("[data-community-events]") ||
    document.querySelector("[data-join-count]")
  ) {
    fetchHubData();
  }
});
