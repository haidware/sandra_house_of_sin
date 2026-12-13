(() => {
  const ageGate = document.querySelector("#connect-age-gate");
  const ageForm = document.querySelector("#connect-age-form");
  const content = document.querySelector("#connect-content");
  const notice = document.querySelector("#connect-notice");
  const feedNotice = document.querySelector("#connect-feed-notice");
  const filters = document.querySelector("#connect-filters");
  const profileGrid = document.querySelector("#connect-profile-grid");
  const refreshButton = document.querySelector("#connect-refresh");
  const profileDialog = document.querySelector("#connect-profile-dialog");
  const dialogTitle = document.querySelector("#connect-dialog-title");
  const dialogMedia = document.querySelector("#connect-dialog-media");
  const dialogClose = document.querySelector("#connect-dialog-close");
  const dialogWhatsapp = document.querySelector("#connect-dialog-whatsapp");
  const state = {
    profiles: [],
    interests: [],
    adminWhatsappUrl: ""
  };

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function showNotice(message, type = "") {
    notice.textContent = message;
    notice.className = `connect-notice${type ? ` is-${type}` : ""}`;
  }

  function showFeedNotice(message, type = "") {
    feedNotice.textContent = message;
    feedNotice.className = `connect-notice${type ? ` is-${type}` : ""}`;
  }

  async function request(url, options = {}) {
    const headers = new Headers(options.headers || {});
    if (options.body && !(options.body instanceof Blob)) {
      headers.set("Content-Type", "application/json");
      options.body = JSON.stringify(options.body);
    }
    const response = await fetch(url, {
      ...options,
      headers,
      credentials: "same-origin",
      cache: "no-store"
    });
    let result;
    try {
      result = await response.json();
    } catch {
      throw new Error(`The server returned an invalid response (${response.status}).`);
    }
    if (!response.ok) throw new Error(result.error || `Request failed (${response.status}).`);
    return result;
  }

  function whatsappLink(profileName = "") {
    if (!state.adminWhatsappUrl) return "";
    const url = new URL(state.adminWhatsappUrl);
    const message = profileName
      ? `Hello, I am interested in ${profileName}'s profile on Meet the Ladies. Could you help me with an introduction?`
      : "Hello, I would like to enquire about Meet the Ladies.";
    url.searchParams.set("text", message);
    return url.href;
  }

  function setWhatsappLink(anchor, profileName = "") {
    const url = whatsappLink(profileName);
    anchor.hidden = !url;
    if (url) {
      anchor.href = url;
      anchor.target = "_blank";
      anchor.rel = "noopener noreferrer";
    } else {
      anchor.removeAttribute("href");
    }
  }

  function showAgeGatedContent() {
    ageGate.hidden = true;
    content.hidden = false;
    setWhatsappLink(document.querySelector("#connect-admin-whatsapp"));
    setWhatsappLink(document.querySelector("#connect-hero-whatsapp"));
    document.querySelector("#connect-contact-unavailable").hidden = Boolean(state.adminWhatsappUrl);
    return loadProfiles();
  }

  function renderInterestFilter() {
    const select = filters.elements.interest;
    const previous = select.value;
    select.replaceChildren(new Option("All interests", ""));
    for (const interest of state.interests) {
      select.add(new Option(interest.name, interest.id));
    }
    if (state.interests.some((interest) => interest.id === previous)) select.value = previous;
  }

  function createProfileCard(profile) {
    const card = element("article", "connect-profile-card");
    const media = element("div", "connect-profile-media");
    if (profile.thumbnail_url) {
      const image = document.createElement("img");
      image.src = profile.thumbnail_url;
      image.alt = `Approved profile photo of ${profile.display_name}`;
      image.loading = "lazy";
      media.append(image);
    } else {
      media.append(element("span", "connect-profile-placeholder", "Profile photo coming soon"));
    }
    if (profile.is_featured) media.append(element("span", "connect-featured", "Featured"));

    const copy = element("div", "connect-profile-copy");
    copy.append(element("h3", "", profile.display_name));
    copy.append(element(
      "p",
      "connect-profile-meta",
      [profile.age ? `${profile.age}` : "", profile.location].filter(Boolean).join(" · ")
    ));
    if (profile.biography) copy.append(element("p", "connect-profile-bio", profile.biography));

    const tags = element("div", "connect-tags");
    for (const interest of profile.interests || []) tags.append(element("span", "", interest));
    if (tags.childElementCount) copy.append(tags);

    const actions = element("div", "connect-card-actions");
    const gallery = element("button", "button button-outline", "View photos & video");
    gallery.type = "button";
    gallery.addEventListener("click", () => openProfileGallery(profile)
      .catch((error) => showFeedNotice(`Could not load this profile: ${error.message}`, "error")));
    actions.append(gallery);
    if (state.adminWhatsappUrl) {
      const enquire = element("a", "button button-gold", "Enquire on WhatsApp");
      setWhatsappLink(enquire, profile.display_name);
      actions.append(enquire);
    }
    copy.append(actions);
    card.append(media, copy);
    return card;
  }

  function renderProfiles() {
    const formData = new FormData(filters);
    const location = String(formData.get("location") || "").trim().toLocaleLowerCase();
    const interestId = String(formData.get("interest") || "");
    const interestName = state.interests.find((item) => item.id === interestId)?.name.toLocaleLowerCase() || "";
    const visibleProfiles = state.profiles.filter((profile) => {
      const locationMatches = !location || (profile.location || "").toLocaleLowerCase().includes(location);
      const interestMatches = !interestName
        || (profile.interests || []).some((interest) => interest.toLocaleLowerCase() === interestName);
      return locationMatches && interestMatches;
    });
    profileGrid.replaceChildren();
    if (!visibleProfiles.length) {
      profileGrid.append(element("p", "connect-empty", state.profiles.length
        ? "No profiles match those filters. Try another location or interest."
        : "There are no published profiles yet. Please check back soon."));
      return;
    }
    for (const profile of visibleProfiles) profileGrid.append(createProfileCard(profile));
  }

  async function loadProfiles() {
    profileGrid.replaceChildren(element("p", "connect-empty", "Loading approved profiles…"));
    refreshButton.disabled = true;
    try {
      const result = await request("/api/connect/profiles");
      state.profiles = Array.isArray(result.profiles) ? result.profiles : [];
      state.interests = Array.isArray(result.interests) ? result.interests : [];
      state.adminWhatsappUrl = typeof result.admin_whatsapp_url === "string"
        ? result.admin_whatsapp_url
        : "";
      renderInterestFilter();
      setWhatsappLink(document.querySelector("#connect-admin-whatsapp"));
      setWhatsappLink(document.querySelector("#connect-hero-whatsapp"));
      document.querySelector("#connect-contact-unavailable").hidden = Boolean(state.adminWhatsappUrl);
      renderProfiles();
      showFeedNotice(state.adminWhatsappUrl
        ? "Choose a profile and contact the admin on WhatsApp for an introduction."
        : "Profiles are available. Admin WhatsApp enquiries are being configured.");
    } catch (error) {
      showFeedNotice(`Could not load profiles: ${error.message}`, "error");
    } finally {
      refreshButton.disabled = false;
    }
  }

  async function openProfileGallery(profile) {
    dialogTitle.textContent = profile.display_name;
    dialogMedia.replaceChildren(element("p", "connect-empty", "Loading approved profile media…"));
    setWhatsappLink(dialogWhatsapp, profile.display_name);
    profileDialog.showModal();
    const result = await request(`/api/connect/profiles/${encodeURIComponent(profile.id)}/media`);
    dialogMedia.replaceChildren();
    if (!result.media || !result.media.length) {
      dialogMedia.append(element("p", "connect-empty", "No additional approved media is available."));
      return;
    }
    for (const item of result.media) {
      if (item.media_type === "photo") {
        const image = document.createElement("img");
        image.src = item.signed_url;
        image.alt = `Approved photo of ${profile.display_name}`;
        image.loading = "lazy";
        dialogMedia.append(image);
      } else {
        const video = document.createElement("video");
        video.src = item.signed_url;
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        video.setAttribute("aria-label", `${profile.display_name}'s introduction video`);
        dialogMedia.append(video);
      }
    }
  }

  ageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ageForm.elements.confirm.checked) {
      showNotice("Confirm that you are at least 18 years old to continue.", "error");
      return;
    }
    const button = ageForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showNotice("Confirming age…");
    try {
      await request("/api/connect/age-gate/confirm", {
        method: "POST",
        body: { confirm: true }
      });
      showNotice("");
      await showAgeGatedContent();
    } catch (error) {
      showNotice(`Could not continue: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    renderProfiles();
  });
  refreshButton.addEventListener("click", () => {
    loadProfiles();
  });
  dialogClose.addEventListener("click", () => profileDialog.close());
  profileDialog.addEventListener("click", (event) => {
    if (event.target === profileDialog) profileDialog.close();
  });

  request("/api/connect/age-gate/status")
    .then((result) => {
      if (result.confirmed) return showAgeGatedContent();
      ageGate.hidden = false;
      content.hidden = true;
    })
    .catch((error) => showNotice(`Ladies Connect is unavailable: ${error.message}`, "error"));
})();
