/* ============================================================
   Ward 4 Faith Leaders — Site JavaScript
   Handles mobile menu, image lightbox, and Join Us form mailto.
   ============================================================ */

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

  // 3. Join Us form handler
  // Note: Opens a pre-filled email to info@ward4faithleaders.com so it works
  // with zero server setup. To switch to a form backend later (Formspree,
  // Web3Forms, or a Cloudflare Worker), replace the mailto block below with a
  // fetch() POST request to your endpoint.
  const joinForm = document.querySelector("[data-join-form]");
  if (joinForm) {
    const statusBox = document.querySelector("[data-form-status]");
    joinForm.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!joinForm.reportValidity()) return;

      const name = joinForm.querySelector("#name").value.trim();
      const org = joinForm.querySelector("#organization").value.trim();
      const email = joinForm.querySelector("#email").value.trim();
      const message = joinForm.querySelector("#message").value.trim();
      const subscribe = joinForm.querySelector("#subscribe").checked;

      const subject = `Ward 4 Faith Leaders Inquiry from ${name}`;
      const bodyLines = [
        `Name: ${name}`,
        `Church or Organization: ${org || "(Not provided)"}`,
        `Best Email: ${email}`,
        `Future event updates: ${subscribe ? "Yes, please keep me informed." : "No"}`,
        "",
        "Message:",
        message || "(No message provided)",
      ];
      const mailtoUrl =
        `mailto:info@ward4faithleaders.com?subject=${encodeURIComponent(subject)}` +
        `&body=${encodeURIComponent(bodyLines.join("\n"))}`;

      window.location.href = mailtoUrl;

      if (statusBox) {
        statusBox.innerHTML = `
          <strong>Your email app should open with this message ready to send.</strong><br>
          If it did not open automatically, click <a href="${mailtoUrl}">open email draft</a>
          or email us directly at <a href="mailto:info@ward4faithleaders.com">info@ward4faithleaders.com</a>.
        `;
        statusBox.classList.add("is-visible");
      }
    });
  }

  // 4. Copy email helper buttons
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

  // 5. Auto-update copyright year
  const yearEl = document.querySelector("[data-year]");
  if (yearEl) {
    yearEl.textContent = String(new Date().getFullYear());
  }
});
