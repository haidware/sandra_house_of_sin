(() => {
  const ageGate = document.querySelector("#connect-age-gate");
  const ageForm = document.querySelector("#connect-age-form");
  const content = document.querySelector("#connect-content");
  const notice = document.querySelector("#connect-notice");
  const accountNotice = document.querySelector("#connect-account-notice");
  const feedNotice = document.querySelector("#connect-feed-notice");
  const filters = document.querySelector("#connect-filters");
  const profileGrid = document.querySelector("#connect-profile-grid");
  const refreshButton = document.querySelector("#connect-refresh");
  const profileDetail = document.querySelector("#connect-profile-detail");
  const profileCoverMedia = document.querySelector("#connect-profile-cover-media");
  const profileAvatar = document.querySelector("#connect-profile-avatar");
  const profileDetailName = document.querySelector("#connect-profile-detail-name");
  const profileDetailLocation = document.querySelector("#connect-profile-detail-location");
  const profileStoryPreview = document.querySelector("#connect-profile-story-preview");
  const profileDetailKinks = document.querySelector("#connect-profile-detail-kinks");
  const profileDetailCharge = document.querySelector("#connect-profile-detail-charge");
  const profileDetailTransport = document.querySelector("#connect-profile-detail-transport");
  const profileDetailStory = document.querySelector("#connect-profile-detail-story");
  const profileGallery = document.querySelector("#connect-profile-gallery");
  const profileDetailKinksSummary = document.querySelector("#connect-profile-detail-kinks-summary");
  const profileDetailChargeSummary = document.querySelector("#connect-profile-detail-charge-summary");
  const profileDetailTransportSummary = document.querySelector("#connect-profile-detail-transport-summary");
  const profileChargeSummary = document.querySelector(".connect-profile-charge-summary");
  const profileChargeTab = document.querySelector("#connect-profile-tab-charges");
  const profileChargePanel = document.querySelector("#connect-profile-panel-charges");
  const profileTabs = document.querySelector("#connect-profile-tabs");
  const profileMediaDialog = document.querySelector("#connect-profile-media-dialog");
  const profileMediaClose = document.querySelector("#connect-profile-media-close");
  const profileMediaPosition = document.querySelector("#connect-profile-media-position");
  const profileCarousel = document.querySelector("#connect-profile-carousel-track");
  const profileCarouselCount = document.querySelector("#connect-profile-carousel-count");
  const profileCarouselPrevious = document.querySelector("#connect-profile-previous");
  const profileCarouselNext = document.querySelector("#connect-profile-next");
  const profileDetailNotice = document.querySelector("#connect-profile-notice");
  const profileMessageButton = document.querySelector("#connect-profile-message");
  const profileShareButton = document.querySelector("#connect-profile-share");
  const profileBackButton = document.querySelector("#connect-profile-back");
  const profileShareDialog = document.querySelector("#connect-profile-share-dialog");
  const profileShareLink = document.querySelector("#connect-profile-share-link");
  const profileShareCopy = document.querySelector("#connect-profile-share-copy");
  const profileShareNative = document.querySelector("#connect-profile-share-native");
  const profileShareClose = document.querySelector("#connect-profile-share-close");
  const profileShareNotice = document.querySelector("#connect-profile-share-notice");
  const messageDialog = document.querySelector("#connect-message-dialog");
  const messageForm = document.querySelector("#connect-message-form");
  const messageClose = document.querySelector("#connect-message-close");
  const messageProfileLabel = document.querySelector("#connect-message-profile");
  const messageNotice = document.querySelector("#connect-message-notice");
  const signupForm = document.querySelector("#connect-signup-form");
  const loginForm = document.querySelector("#connect-login-form");
  const resendConfirmationButton = document.querySelector("#connect-resend-confirmation");
  const passwordRecoveryButton = document.querySelector("#connect-request-password-reset");
  const passwordUpdateForm = document.querySelector("#connect-password-update-form");
  const authForms = document.querySelector("#connect-auth-forms");
  const requestedAuthMode = new URLSearchParams(window.location.search).get("auth");
  const authMode = ["signup", "login"].includes(requestedAuthMode)
    ? requestedAuthMode
    : window.location.hash === "#join" ? "signup" : null;
  const authTitle = document.querySelector("#connect-auth-title");
  const authDescription = document.querySelector("#connect-auth-description");
  const signupLink = document.querySelector("#connect-signup-link");
  const loginLink = document.querySelector("#connect-login-link");
  const ageContinue = document.querySelector("#connect-age-continue");
  const dashboard = document.querySelector("#connect-member-dashboard");
  const profileForm = document.querySelector("#connect-profile-form");
  const profileKinks = document.querySelector("#connect-profile-kinks");
  const profileMediaGrid = document.querySelector("#connect-member-media-grid");
  const state = {
    account: null,
    kinks: [],
    profiles: [],
    activeProfile: null,
    profileNavigationPushed: false,
    profileMedia: [],
    profileSlideCount: 0,
    memberMedia: [],
    messageProfile: null,
    passwordRecovery: false
  };

  if (authMode === "signup" || authMode === "login") {
    if (authMode === "signup" && requestedAuthMode !== "signup") {
      const signupUrl = new URL(window.location.href);
      signupUrl.searchParams.set("auth", "signup");
      signupUrl.hash = "";
      window.history.replaceState(null, "", signupUrl);
    }
    document.body.classList.add("connect-auth-page");
    authForms.classList.add(`is-${authMode}`);
    const signingUp = authMode === "signup";
    authTitle.textContent = signingUp ? "Join the Sisters" : "Welcome back";
    authDescription.textContent = signingUp
      ? "Create your account to join the conversation. Ladies need a one-time signup code to create a profile."
      : "Log in to comment, manage your profile or join the community conversation.";
    document.title = `${signingUp ? "Join the Sisters" : "Log in"} | House of Sin`;
    if (signingUp) {
      signupLink.setAttribute("aria-current", "page");
      loginLink.removeAttribute("aria-current");
    } else {
      loginLink.setAttribute("aria-current", "page");
      signupLink.removeAttribute("aria-current");
    }
    ageContinue.textContent = signingUp ? "Continue to Join the Sisters" : "Continue to Log in";
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function showNotice(target, message, type = "") {
    target.textContent = message;
    target.className = `connect-notice${type ? ` is-${type}` : ""}`;
  }

  function appendShareIcon(button) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("connect-share-icon");
    const lines = document.createElementNS("http://www.w3.org/2000/svg", "path");
    lines.setAttribute("d", "m8.2 11 7.5-4.1m-7.5 6.2 7.5 4.1");
    svg.append(lines);
    for (const [x, y] of [[6, 12], [18, 5], [18, 19]]) {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", String(x));
      circle.setAttribute("cy", String(y));
      circle.setAttribute("r", "2.5");
      svg.append(circle);
    }
    button.append(svg);
  }

  function createShareButton(profile) {
    const button = element("button", "button button-outline connect-share-button");
    button.type = "button";
    button.setAttribute("aria-label", `Share ${profile.alias}'s profile`);
    appendShareIcon(button);
    button.addEventListener("click", () => shareProfile(profile));
    return button;
  }

  function shareProfile(profile) {
    const url = new URL(window.location.pathname, window.location.origin);
    url.searchParams.set("profile", profile.id);
    profileShareLink.value = url.href;
    profileShareDialog.dataset.profileAlias = profile.alias;
    profileShareNative.hidden = typeof navigator.share !== "function";
    showNotice(profileShareNotice, "");
    profileShareDialog.showModal();
  }

  async function copyProfileShareLink() {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(profileShareLink.value);
      } else {
        profileShareLink.focus();
        profileShareLink.select();
        if (!document.execCommand("copy")) {
          throw new Error("Copy is unavailable in this browser.");
        }
      }
      showNotice(profileShareNotice, "Profile link copied. You can now paste it into a message.", "success");
    } catch (error) {
      profileShareLink.focus();
      profileShareLink.select();
      showNotice(profileShareNotice, `Could not copy the link automatically: ${error.message} The link is selected so you can copy it manually.`, "error");
    }
  }

  async function shareProfileLink() {
    try {
      const alias = profileShareDialog.dataset.profileAlias || "this sister";
      await navigator.share({
        title: `${alias} | House of Sin`,
        text: `View ${alias}'s profile on House of Sin.`,
        url: profileShareLink.value
      });
    } catch (error) {
      if (error.name !== "AbortError") {
        showNotice(profileShareNotice, `Could not open the share options: ${error.message}`, "error");
      }
    }
  }

  function createVideoPlayer(src, label, {
    preload = "metadata",
    controls = true,
    muted = false,
    autoplay = false,
    loop = false
  } = {}) {
    const video = document.createElement("video");
    video.src = src;
    video.controls = controls;
    video.preload = preload;
    video.muted = muted;
    video.autoplay = autoplay;
    video.loop = loop;
    video.playsInline = true;
    video.setAttribute("aria-label", label);
    video.addEventListener("error", () => {
      if (!video.isConnected) return;
      video.replaceWith(element(
        "p",
        "connect-video-error",
        "Video playback failed. Refresh the page; if it continues, upload an MP4 (H.264) or WebM video."
      ));
    });
    return video;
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

  function requireMemberAction(message = "Register or sign in to comment.") {
    if (state.account && state.account.email_confirmed
      && state.account.member.status === "approved") return true;
    showNotice(accountNotice, message, "error");
    document.querySelector("#join").scrollIntoView({ behavior: "smooth" });
    return false;
  }

  function renderKinkOptions(container, selectedIds = []) {
    const selected = new Set(selectedIds);
    container.replaceChildren();
    if (!state.kinks.length) {
      container.append(element("p", "connect-empty", "No kinks are available yet. Check back later."));
      return;
    }
    for (const kink of state.kinks) {
      const label = element("label", "connect-kink-option");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "kink_id";
      checkbox.value = kink.id;
      checkbox.checked = selected.has(kink.id);
      label.append(checkbox, element("span", "", kink.name));
      container.append(label);
    }
  }

  function selectedKinkIds() {
    return [...profileKinks.querySelectorAll('input[name="kink_id"]:checked')].map((input) => input.value);
  }

  function renderInterestFilter() {
    const select = filters.elements.kink;
    const previous = select.value;
    select.replaceChildren(new Option("All kinks", ""));
    for (const kink of state.kinks) select.add(new Option(kink.name, kink.id));
    if (state.kinks.some((kink) => kink.id === previous)) select.value = previous;
  }

  function createProfileCard(profile) {
    const card = element("article", "connect-profile-card");
    const copy = element("div", "connect-profile-copy");
    if (profile.is_featured) copy.append(element("span", "connect-featured", "Featured"));
    copy.append(element("h3", "", profile.alias));
    if (profile.location) copy.append(element("p", "connect-profile-location", profile.location));
    if (profile.kinks.length) {
      copy.append(element("p", "connect-profile-label", "Kinks"));
      const tags = element("div", "connect-tags");
      for (const kink of profile.kinks) tags.append(element("span", "", kink));
      copy.append(tags);
    }

    const actions = element("div", "connect-card-actions");
    const viewProfile = element("button", "button button-outline connect-profile-view", "View profile");
    viewProfile.type = "button";
    viewProfile.addEventListener("click", () => {
      openProfileDetail(profile).catch((error) => {
        showNotice(profileDetailNotice, `Could not open this profile: ${error.message}`, "error");
      });
    });
    actions.append(viewProfile, createShareButton(profile));
    copy.append(actions);
    card.append(copy);
    return card;
  }

  function formatProfileCharge(amount) {
    if (!Number.isSafeInteger(amount) || amount < 1) return "";
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: "NGN",
      maximumFractionDigits: 0
    }).format(amount);
  }

  function renderProfileKinks(container, kinks) {
    container.replaceChildren();
    if (kinks.length) {
      for (const kink of kinks) container.append(element("span", "", kink));
    } else {
      container.append(element("p", "connect-empty", "No kinks have been listed."));
    }
  }

  function renderProfileChargeDetails(profile) {
    const charge = formatProfileCharge(profile.fixed_charge_ngn);
    const hasCharge = Boolean(charge);
    const transport = profile.location
      ? `Transport is not included for bookings outside ${profile.location}.`
      : "Transport is not included for bookings outside this sister's listed location.";
    profileChargeSummary.hidden = !hasCharge;
    profileChargeTab.hidden = !hasCharge;
    profileChargePanel.hidden = !hasCharge;
    profileTabs.classList.toggle("has-profile-charges", hasCharge);
    profileDetailCharge.textContent = charge;
    profileDetailChargeSummary.textContent = charge;
    profileDetailTransport.textContent = transport;
    profileDetailTransportSummary.textContent = transport;
  }

  function renderProfiles() {
    const locationTerm = String(new FormData(filters).get("location") || "").trim().toLocaleLowerCase();
    const kinkId = String(new FormData(filters).get("kink") || "");
    const kinkName = state.kinks.find((item) => item.id === kinkId)?.name.toLocaleLowerCase() || "";
    const matches = state.profiles.filter((profile) => !kinkName
      || profile.kinks.some((kink) => kink.toLocaleLowerCase() === kinkName))
      .filter((profile) => !locationTerm
        || String(profile.location || "").toLocaleLowerCase().includes(locationTerm));
    profileGrid.replaceChildren();
    if (!matches.length) {
      profileGrid.append(element("p", "connect-empty", state.profiles.length
        ? "No profiles match those filters. Try another location or kink."
        : "There are no public profiles yet. Please check back soon."));
      return;
    }

    for (const profile of matches) profileGrid.append(createProfileCard(profile));
  }

  async function loadProfiles() {
    profileGrid.replaceChildren(element("p", "connect-empty", "Loading profiles…"));
    refreshButton.disabled = true;
    try {
      const result = await request("/api/connect/profiles");
      state.profiles = Array.isArray(result.profiles) ? result.profiles : [];
      state.kinks = Array.isArray(result.kinks) ? result.kinks : [];
      renderInterestFilter();
      if (state.account && state.account.member.member_type === "lady") {
        renderKinkOptions(profileKinks);
      }
      renderProfiles();
    } catch (error) {
      showNotice(feedNotice, `Could not load profiles: ${error.message}`, "error");
    } finally {
      refreshButton.disabled = false;
    }
  }

  function renderProfileMedia(items) {
    state.memberMedia = items;
    profileMediaGrid.replaceChildren();
    if (!items.length) {
      profileMediaGrid.append(element("p", "connect-empty", "No profile media uploaded."));
      return;
    }
    for (const item of items) {
      const card = element("article", "connect-member-media-card");
      card.append(element("p", "", item.media_type === "photo" ? "Photo" : "Introduction video"));
      if (item.media_type === "photo") {
        const preview = document.createElement("img");
        preview.src = item.signed_url;
        preview.alt = "Your profile photo";
        preview.addEventListener("error", () => {
          preview.replaceWith(element("p", "connect-media-error", "Photo preview could not be loaded. Refresh and try again."));
        }, { once: true });
        card.append(preview);
      } else {
        card.append(createVideoPlayer(item.signed_url, "Your introduction video"));
      }
      const remove = element("button", "connect-text-button", "Remove");
      remove.type = "button";
      remove.addEventListener("click", async () => {
        if (!window.confirm("Remove this media from your profile?")) return;
        try {
          await request(`/api/connect/me/media/${encodeURIComponent(item.id)}`, { method: "DELETE" });
          await loadMemberProfile();
        } catch (error) {
          showNotice(accountNotice, `Could not remove media: ${error.message}`, "error");
        }
      });
      card.append(remove);
      profileMediaGrid.append(card);
    }
  }

  async function loadMemberProfile() {
    if (!state.account || state.account.member.member_type !== "lady") return;
    const result = await request("/api/connect/me");
    const profile = result.member.profile || {};
    profileForm.elements.alias.value = profile.display_name || "";
    profileForm.elements.location.value = profile.location || "";
    profileForm.elements.fixed_charge_ngn.value = profile.fixed_charge_ngn ?? "";
    profileForm.elements.adventure_story.value = profile.biography || "";
    profileForm.elements.is_visible.checked = Boolean(profile.is_visible);
    renderKinkOptions(profileKinks, result.interest_ids || []);
    renderProfileMedia(result.media || []);
  }

  async function loadAccount() {
    try {
      if (state.passwordRecovery) {
        authForms.hidden = true;
        dashboard.hidden = true;
        passwordUpdateForm.hidden = false;
        return;
      }
      const result = await request("/api/connect/auth/session");
      if (!result.authenticated) {
        state.account = null;
        document.body.classList.remove("has-connect-account");
        authForms.hidden = false;
        dashboard.hidden = true;
        return;
      }
      state.account = result;
      document.body.classList.add("has-connect-account");
      authForms.hidden = true;
      dashboard.hidden = false;
      document.querySelector("#connect-member-alias").textContent =
        result.member.profile && result.member.profile.display_name || "Member";
      const memberStatus = "Your age and email remain private. Lady profiles show only a city and state/region.";
      document.querySelector("#connect-member-status").textContent = result.email_confirmed
        ? memberStatus
        : "Confirm your email using the link we sent before commenting.";
      const isLady = result.member.member_type === "lady";
      document.querySelector("#connect-lady-tools").hidden = !isLady;
      if (isLady) await loadMemberProfile();
    } catch (error) {
      showNotice(accountNotice, `Could not load your account: ${error.message}`, "error");
    }
  }

  async function showAgeGatedContent() {
    ageGate.hidden = true;
    content.hidden = false;
    await Promise.all([loadProfiles(), loadAccount()]);
    await syncProfileRoute();
    if (window.location.hash === "#discover" && !state.activeProfile) {
      requestAnimationFrame(() => document.querySelector("#discover").scrollIntoView({
        behavior: "smooth",
        block: "start"
      }));
    }
  }

  async function completeAuthRedirect() {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const refreshToken = params.get("refresh_token");
    const type = params.get("type");
    const error = params.get("error");
    const errorDescription = params.get("error_description");
    if (!params.has("access_token") && !refreshToken && !error && !errorDescription) return;

    const cleanUrl = new URL(window.location.href);
    cleanUrl.hash = "";
    window.history.replaceState(null, "", cleanUrl);

    if (error || errorDescription) {
      showNotice(accountNotice, `Email confirmation failed: ${errorDescription || error}`, "error");
      return;
    }
    if (!["signup", "recovery"].includes(type)) return;
    if (!refreshToken) {
      showNotice(accountNotice, "This email link is incomplete. Request a new link and open the newest email.", "error");
      return;
    }

    try {
      await request("/api/connect/auth/complete", {
        method: "POST",
        body: { refresh_token: refreshToken }
      });
      if (type === "recovery") {
        state.passwordRecovery = true;
        authForms.hidden = true;
        dashboard.hidden = true;
        passwordUpdateForm.hidden = false;
        showNotice(accountNotice, "Your recovery link is confirmed. Choose a new password below.", "success");
        return;
      }
      showNotice(accountNotice, "Your email is confirmed. You are now signed in.", "success");
    } catch (requestError) {
      showNotice(accountNotice, `Could not complete email confirmation: ${requestError.message}`, "error");
    }
  }

  async function loadPrivatePhoto(file) {
    if (typeof createImageBitmap === "function") {
      try {
        const bitmap = await createImageBitmap(file);
        return { source: bitmap, close: () => bitmap.close() };
      } catch {
        // Fall back to the browser's image decoder for formats not handled by createImageBitmap.
      }
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("This photo could not be decoded."));
        element.src = objectUrl;
      });
      return { source: image, close: () => URL.revokeObjectURL(objectUrl) };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  async function canvasBlob(canvas, contentType, quality) {
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error("This photo could not be converted."));
      }, contentType, quality);
    });
  }

  async function preparePrivatePhoto(file) {
    const acceptedTypes = ["image/jpeg", "image/png", "image/webp"];
    const extension = file.name.split(".").pop().toLowerCase();
    const acceptedExtensions = ["jpg", "jpeg", "png", "webp"];
    if ((!acceptedTypes.includes(file.type) && !acceptedExtensions.includes(extension))
      || !file.size || file.size > 10 * 1024 * 1024) {
      throw new Error("Choose an image no larger than 10 MB.");
    }
    const photo = await loadPrivatePhoto(file);
    try {
      const scale = Math.min(1, 2048 / Math.max(photo.source.width, photo.source.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(photo.source.width * scale));
      canvas.height = Math.max(1, Math.round(photo.source.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This photo could not be prepared privately.");
      context.drawImage(photo.source, 0, 0, canvas.width, canvas.height);
      if (file.type === "image/jpeg" || ["jpg", "jpeg"].includes(extension)) {
        const jpeg = await canvasBlob(canvas, "image/jpeg", 0.9);
        if (jpeg.type === "image/jpeg") return jpeg;
      }
      const webp = await canvasBlob(canvas, "image/webp", 0.9);
      if (webp.type === "image/webp") return webp;
      const jpeg = await canvasBlob(canvas, "image/jpeg", 0.9);
      if (jpeg.type === "image/jpeg") return jpeg;
      if (webp.type === "image/png") return webp;
      throw new Error("This browser could not prepare the photo in a supported format.");
    } finally {
      photo.close();
    }
  }

  async function uploadMemberMedia() {
    if (!requireMemberAction("Sign in to manage profile media.")) return false;
    if (!state.account || state.account.member.member_type !== "lady") {
      throw new Error("Only lady accounts can upload profile media.");
    }
    const photos = document.querySelector("#connect-photo-upload");
    const video = document.querySelector("#connect-video-upload");
    const confirmed = document.querySelector("#connect-media-confirmed");
    if (!photos.files.length && !video.files.length) {
      showNotice(accountNotice, "Select a photo or video to upload.", "error");
      return false;
    }
    if ((photos.files.length || video.files.length) && !confirmed.checked) {
      showNotice(accountNotice, "Check the privacy confirmation before uploading your media.", "error");
      confirmed.focus({ preventScroll: true });
      confirmed.scrollIntoView({ behavior: "smooth", block: "center" });
      return false;
    }
    const videoTypes = {
      "video/mp4": "mp4",
      "video/webm": "webm",
      "video/quicktime": "mov"
    };
    const videoUploads = Array.from(video.files, (file) => {
      const extension = file.name.split(".").pop().toLowerCase();
      const contentType = videoTypes[file.type]
        ? file.type
        : file.type === "" && extension === "mov" ? "video/quicktime" : null;
      if (!contentType || file.size > 50 * 1024 * 1024) {
        throw new Error("Choose an MP4, WebM, or iPhone MOV video no larger than 50 MB.");
      }
      return { file, contentType };
    });
    const currentVideoCount = state.memberMedia.filter((item) =>
      item.media_type === "intro_video" && item.moderation_status !== "rejected").length;
    if (currentVideoCount + videoUploads.length > 5) {
      throw new Error("A profile can have up to five videos. Remove a video or select fewer files.");
    }
    for (const file of photos.files) {
      const blob = await preparePrivatePhoto(file);
      await request("/api/connect/me/media?type=photo", {
        method: "POST",
        headers: { "Content-Type": blob.type },
        body: blob
      });
    }
    for (const { file, contentType } of videoUploads) {
      await request("/api/connect/me/media?type=intro_video", {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: file
      });
    }
    photos.value = "";
    video.value = "";
    confirmed.checked = false;
    showNotice(accountNotice, "Your profile media was uploaded successfully.", "success");
    try {
      await loadMemberProfile();
    } catch (error) {
      showNotice(accountNotice, `Media uploaded, but the profile media list could not refresh: ${error.message}`, "error");
    }
    return true;
  }

  function updateProfileCarousel() {
    const count = state.profileSlideCount;
    if (!count) {
      profileCarouselCount.textContent = "0 / 0";
      profileMediaPosition.textContent = "Spotlight";
      profileCarouselPrevious.disabled = true;
      profileCarouselNext.disabled = true;
      return;
    }
    const width = profileCarousel.clientWidth;
    const index = width ? Math.min(count - 1, Math.round(profileCarousel.scrollLeft / width)) : 0;
    profileCarouselCount.textContent = `${index + 1} / ${count}`;
    profileMediaPosition.textContent = `Spotlight · ${index + 1} of ${count}`;
    profileCarouselPrevious.disabled = index === 0;
    profileCarouselNext.disabled = index === count - 1;
  }

  function renderProfileCover(items, profile) {
    profileCoverMedia.replaceChildren();
    profileAvatar.replaceChildren();
    const cover = items.find((item) => item.media_type === "photo") || items[0];
    if (!cover) {
      profileCoverMedia.append(element("p", "connect-profile-cover-empty", "No profile media yet"));
      profileAvatar.append(element("span", "connect-profile-avatar-initial", profile.alias.slice(0, 1).toUpperCase()));
      return;
    }
    if (cover.media_type === "photo") {
      const image = document.createElement("img");
      image.src = cover.signed_url;
      image.alt = "";
      image.addEventListener("error", () => {
        profileCoverMedia.replaceChildren(element("p", "connect-profile-cover-empty", "This photo could not be loaded. Please try again later."));
        profileAvatar.replaceChildren(element("span", "connect-profile-avatar-initial", profile.alias.slice(0, 1).toUpperCase()));
      }, { once: true });
      profileCoverMedia.append(image);
      profileAvatar.append(image.cloneNode());
    } else {
      profileCoverMedia.append(createVideoPlayer(
        cover.signed_url,
        `Cover video for ${profile.alias}`,
        { controls: false, muted: true, autoplay: true, loop: true }
      ));
      profileAvatar.append(element("span", "connect-profile-avatar-initial", profile.alias.slice(0, 1).toUpperCase()));
    }
  }

  function renderProfileCarousel(items, profile) {
    profileCarousel.replaceChildren();
    state.profileSlideCount = items.length;
    if (!items.length) {
      profileCarousel.append(element("p", "connect-profile-carousel-empty", "No profile photos or videos are available yet."));
      updateProfileCarousel();
      return;
    }
    for (const item of items) {
      const slide = element("div", "connect-profile-carousel-slide");
      if (item.media_type === "photo") {
        const image = document.createElement("img");
        image.src = item.signed_url;
        image.alt = `Profile photo for ${profile.alias}`;
        image.loading = "lazy";
        image.addEventListener("error", () => {
          slide.replaceChildren(element("p", "connect-profile-carousel-empty", "This photo could not be loaded. Please try again later."));
        }, { once: true });
        slide.append(image);
      } else {
        slide.append(createVideoPlayer(item.signed_url, `Profile video for ${profile.alias}`));
      }
      profileCarousel.append(slide);
    }
    profileCarousel.scrollLeft = 0;
    updateProfileCarousel();
  }

  function renderProfileGallery(items, profile) {
    const media = items.filter((item) => item && item.signed_url
      && ["photo", "intro_video"].includes(item.media_type));
    state.profileMedia = media;
    renderProfileCover(media, profile);
    profileGallery.replaceChildren();
    if (!media.length) {
      profileGallery.append(element("p", "connect-empty", "No profile photos or videos are available yet."));
    } else {
      media.forEach((item, index) => {
        const isVideo = item.media_type === "intro_video";
        const tile = element("button", "connect-profile-gallery-item");
        tile.type = "button";
        tile.setAttribute("aria-label", `Open ${isVideo ? "video" : "photo"} ${index + 1} for ${profile.alias}`);
        if (isVideo) {
          tile.append(createVideoPlayer(item.signed_url, `Profile video ${index + 1} for ${profile.alias}`, {
            controls: false,
            muted: true,
            preload: "metadata"
          }));
          tile.append(element("span", "connect-profile-gallery-play", "Play video"));
        } else {
          const image = document.createElement("img");
          image.src = item.signed_url;
          image.alt = `Profile photo ${index + 1} for ${profile.alias}`;
          image.loading = "lazy";
          image.addEventListener("error", () => {
            image.replaceWith(element("span", "connect-profile-image-error", "Photo unavailable"));
          }, { once: true });
          tile.append(image);
          tile.append(element("span", "connect-profile-gallery-play", "Expand"));
        }
        tile.addEventListener("click", () => openProfileMediaViewer(index));
        profileGallery.append(tile);
      });
    }
    renderProfileCarousel(media, profile);
  }

  async function openProfileMediaViewer(index) {
    const profile = state.activeProfile;
    if (!state.profileMedia.length || !profile) return;
    try {
      const result = await request(`/api/connect/profiles/${encodeURIComponent(profile.id)}/media`);
      if (!state.activeProfile || state.activeProfile.id !== profile.id) return;
      renderProfileGallery(result.media || [], profile);
      if (!state.profileMedia.length) return;
      profileMediaDialog.showModal();
      requestAnimationFrame(() => {
        profileCarousel.scrollLeft = Math.min(index, state.profileMedia.length - 1) * profileCarousel.clientWidth;
        updateProfileCarousel();
      });
    } catch (error) {
      showNotice(profileDetailNotice, `Could not open the profile gallery: ${error.message}`, "error");
    }
  }

  async function openProfileDetail(profile, { updateHistory = true } = {}) {
    state.activeProfile = profile;
    state.messageProfile = profile;
    if (profileMediaDialog.open) profileMediaDialog.close();
    profileTabs.querySelector('[data-profile-tab="spotlight"]').click();
    document.body.classList.add("has-connect-profile");
    profileDetail.hidden = false;
    profileDetailName.textContent = profile.alias;
    profileDetailLocation.textContent = profile.location || "Location not provided";
    profileDetailStory.textContent = profile.adventure_story || "No adventure story provided.";
    profileStoryPreview.textContent = profile.adventure_story || "";
    renderProfileKinks(profileDetailKinks, profile.kinks);
    renderProfileKinks(profileDetailKinksSummary, profile.kinks);
    renderProfileChargeDetails(profile);
    profileGallery.replaceChildren(element("p", "connect-empty", "Loading profile media…"));
    profileCoverMedia.replaceChildren(element("p", "connect-profile-cover-empty", "Loading profile media…"));
    profileAvatar.replaceChildren(element("span", "connect-profile-avatar-initial", profile.alias.slice(0, 1).toUpperCase()));
    showNotice(profileDetailNotice, "Loading profile photos and videos…");
    profileCarousel.replaceChildren(element("p", "connect-profile-carousel-empty", "Loading profile media…"));
    state.profileMedia = [];
    state.profileSlideCount = 0;
    updateProfileCarousel();
    if (updateHistory) {
      const url = new URL(window.location.href);
      url.searchParams.set("profile", profile.id);
      window.history.pushState({ profileId: profile.id }, "", url);
      state.profileNavigationPushed = true;
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
    try {
      const result = await request(`/api/connect/profiles/${encodeURIComponent(profile.id)}/media`);
      if (!state.activeProfile || state.activeProfile.id !== profile.id) return;
      renderProfileGallery(result.media || [], profile);
      showNotice(profileDetailNotice, "");
    } catch (error) {
      if (!state.activeProfile || state.activeProfile.id !== profile.id) return;
      showNotice(profileDetailNotice, `Could not load profile media: ${error.message}`, "error");
      throw error;
    }
  }

  async function syncProfileRoute() {
    const profileId = new URLSearchParams(window.location.search).get("profile");
    if (!profileId) {
      state.activeProfile = null;
      state.profileNavigationPushed = false;
      if (profileMediaDialog.open) profileMediaDialog.close();
      document.body.classList.remove("has-connect-profile");
      profileDetail.hidden = true;
      return;
    }
    state.profileNavigationPushed = false;
    const profile = state.profiles.find((item) => item.id === profileId);
    if (!profile) {
      state.activeProfile = null;
      if (profileMediaDialog.open) profileMediaDialog.close();
      profileTabs.querySelector('[data-profile-tab="spotlight"]').click();
      document.body.classList.add("has-connect-profile");
      profileDetail.hidden = false;
      profileDetailName.textContent = "Profile unavailable";
      profileDetailLocation.textContent = "";
      profileStoryPreview.textContent = "";
      profileDetailStory.textContent = "";
      profileDetailKinks.replaceChildren();
      profileDetailKinksSummary.replaceChildren();
      profileDetailCharge.textContent = "";
      profileDetailChargeSummary.textContent = "";
      profileDetailTransport.textContent = "";
      profileDetailTransportSummary.textContent = "";
      profileChargeSummary.hidden = true;
      profileChargeTab.hidden = true;
      profileChargePanel.hidden = true;
      profileTabs.classList.remove("has-profile-charges");
      profileCoverMedia.replaceChildren(element("p", "connect-profile-cover-empty", "This profile is not available."));
      profileAvatar.replaceChildren();
      profileGallery.replaceChildren();
      profileCarousel.replaceChildren(element("p", "connect-profile-carousel-empty", "This profile is not available."));
      state.profileMedia = [];
      state.profileSlideCount = 0;
      updateProfileCarousel();
      showNotice(profileDetailNotice, "This profile is not available or is no longer public.", "error");
      return;
    }
    try {
      await openProfileDetail(profile, { updateHistory: false });
    } catch {
      // The detail view already presents the media-loading error.
    }
  }

  function openMessageDialog(profile) {
    state.messageProfile = profile;
    messageProfileLabel.textContent = `To message ${profile.alias}, continue to the secure ₦10,000 Paystack checkout. After payment, the admin connects you on WhatsApp.`;
    messageForm.reset();
    showNotice(messageNotice, "");
    messageDialog.showModal();
  }

  async function verifyIntroductionReturn() {
    const params = new URLSearchParams(window.location.search);
    if (params.get("introduction") !== "complete") return;
    const reference = params.get("reference") || "";
    if (!reference) {
      showNotice(feedNotice, "Paystack did not return a payment reference. If you were charged, contact the site admin.", "error");
      return;
    }
    showNotice(feedNotice, "Verifying your Paystack payment…");
    try {
      const result = await request("/api/connect/contact/verify", {
        method: "POST",
        body: { reference }
      });
      if (!result.verified) {
        showNotice(feedNotice, "Payment is not confirmed yet. If you were charged, contact the site admin with your Paystack reference.", "error");
        return;
      }
      const whatsappUrl = new URL(result.whatsapp_url);
      if (whatsappUrl.protocol !== "https:" || whatsappUrl.hostname !== "wa.me") {
        throw new Error("The admin WhatsApp redirect is invalid.");
      }
      window.location.replace(whatsappUrl.href);
    } catch (error) {
      showNotice(feedNotice, `Could not verify your introduction payment: ${error.message}`, "error");
    }
  }

  signupForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = signupForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const form = new FormData(signupForm);
      const result = await request("/api/connect/auth/signup", {
        method: "POST",
        body: {
          member_type: form.get("member_type"),
          alias: String(form.get("alias") || "").trim(),
          email: String(form.get("email") || "").trim(),
          password: String(form.get("password") || ""),
          date_of_birth: String(form.get("date_of_birth") || ""),
          adult_confirmed: form.get("adult_confirmed") === "on",
          invite_code: String(form.get("invite_code") || "").trim()
        }
      });
      if (result.needs_email_confirmation) {
        showNotice(
          accountNotice,
          "Registration received. Check your inbox or spam folder for a confirmation email. Confirm your address, then log in here. Your lady signup code is single-use; do not submit this form again.",
          "success"
        );
      } else {
        signupForm.reset();
        await loadAccount();
        showNotice(accountNotice, "Your account was created. Welcome to the community.", "success");
      }
    } catch (error) {
      showNotice(accountNotice, `Could not register: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = loginForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const form = new FormData(loginForm);
      await request("/api/connect/auth/login", {
        method: "POST",
        body: {
          email: String(form.get("email") || "").trim(),
          password: String(form.get("password") || "")
        }
      });
      loginForm.reset();
      await loadAccount();
      showNotice(accountNotice, "You are signed in.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not sign in: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  resendConfirmationButton.addEventListener("click", async () => {
    const email = String(loginForm.elements.email.value || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showNotice(accountNotice, "Enter your email address first.", "error");
      loginForm.elements.email.focus();
      return;
    }
    resendConfirmationButton.disabled = true;
    try {
      const result = await request("/api/connect/auth/resend-confirmation", {
        method: "POST",
        body: { email }
      });
      showNotice(accountNotice, result.message, "success");
    } catch (error) {
      showNotice(accountNotice, `Could not resend confirmation: ${error.message}`, "error");
    } finally {
      resendConfirmationButton.disabled = false;
    }
  });

  passwordRecoveryButton.addEventListener("click", async () => {
    const email = String(loginForm.elements.email.value || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      showNotice(accountNotice, "Enter your email address first.", "error");
      loginForm.elements.email.focus();
      return;
    }
    passwordRecoveryButton.disabled = true;
    try {
      const result = await request("/api/connect/auth/recover", {
        method: "POST",
        body: { email }
      });
      showNotice(accountNotice, result.message, "success");
    } catch (error) {
      showNotice(accountNotice, `Could not request a password reset: ${error.message}`, "error");
    } finally {
      passwordRecoveryButton.disabled = false;
    }
  });

  passwordUpdateForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const password = String(passwordUpdateForm.elements.password.value || "");
    const confirmation = String(passwordUpdateForm.elements.password_confirmation.value || "");
    if (password !== confirmation) {
      showNotice(accountNotice, "The new passwords do not match.", "error");
      return;
    }
    const button = passwordUpdateForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await request("/api/connect/auth/update-password", {
        method: "POST",
        body: { password }
      });
      state.passwordRecovery = false;
      passwordUpdateForm.reset();
      passwordUpdateForm.hidden = true;
      await loadAccount();
      showNotice(accountNotice, "Your password has been updated. You are signed in.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not update your password: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = profileForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await request("/api/connect/me/profile", {
        method: "PATCH",
        body: {
          alias: String(profileForm.elements.alias.value || "").trim(),
          location: String(profileForm.elements.location.value || "").trim(),
          fixed_charge_ngn: String(profileForm.elements.fixed_charge_ngn.value || "").trim()
            ? Number(profileForm.elements.fixed_charge_ngn.value)
            : null,
          adventure_story: String(profileForm.elements.adventure_story.value || "").trim(),
          kink_ids: selectedKinkIds(),
          consent_confirmed: profileForm.elements.consent_confirmed.checked,
          is_visible: profileForm.elements.is_visible.checked
        }
      });
      await loadAccount();
      await loadProfiles();
      showNotice(accountNotice, "Profile saved.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not save your profile: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#connect-post-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await request("/api/connect/posts", {
        method: "POST",
        body: {
          topic: String(form.elements.topic.value || "").trim(),
          body: String(form.elements.body.value || "").trim()
        }
      });
      form.reset();
      showNotice(accountNotice, "Topic published. It is now on the Community page.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not submit the topic: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#connect-logout").addEventListener("click", async () => {
    try {
      await request("/api/connect/auth/logout", { method: "POST", body: {} });
      state.account = null;
      document.body.classList.remove("has-connect-account");
      dashboard.hidden = true;
      authForms.hidden = false;
      showNotice(accountNotice, "You have signed out.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not sign out: ${error.message}`, "error");
    }
  });

  document.querySelector("#connect-upload-media").addEventListener("click", async () => {
    const button = document.querySelector("#connect-upload-media");
    const idleLabel = button.textContent;
    button.disabled = true;
    button.textContent = "Uploading…";
    button.setAttribute("aria-busy", "true");
    showNotice(accountNotice, "Uploading selected media…");
    let uploaded = false;
    try {
      uploaded = await uploadMemberMedia();
    } catch (error) {
      showNotice(accountNotice, `Could not upload media: ${error.message}`, "error");
    }
    button.removeAttribute("aria-busy");
    if (uploaded) {
      button.textContent = "Upload successful";
      window.setTimeout(() => {
        button.textContent = idleLabel;
        button.disabled = false;
      }, 1800);
    } else {
      button.textContent = idleLabel;
      button.disabled = false;
    }
  });

  ageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!ageForm.elements.confirm.checked) {
      showNotice(notice, "Confirm that you are at least 18 years old to continue.", "error");
      return;
    }
    const button = ageForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showNotice(notice, "Confirming age…");
    try {
      await request("/api/connect/age-gate/confirm", {
        method: "POST",
        body: { confirm: true }
      });
      showNotice(notice, "");
      await showAgeGatedContent();
      await verifyIntroductionReturn();
    } catch (error) {
      showNotice(notice, `Could not continue: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  filters.addEventListener("submit", (event) => {
    event.preventDefault();
    renderProfiles();
  });
  filters.elements.location.addEventListener("input", renderProfiles);
  filters.elements.kink.addEventListener("change", renderProfiles);
  refreshButton.addEventListener("click", () => loadProfiles());
  profileTabs.addEventListener("click", (event) => {
    const tab = event.target.closest("[data-profile-tab]");
    if (!tab) return;
    for (const button of profileTabs.querySelectorAll('[role="tab"]')) {
      const selected = button === tab;
      button.classList.toggle("is-active", selected);
      button.tabIndex = selected ? 0 : -1;
      button.setAttribute("aria-selected", String(selected));
    }
    for (const panel of profileDetail.querySelectorAll("[data-profile-panel]")) {
      panel.hidden = panel.dataset.profilePanel !== tab.dataset.profileTab;
    }
  });
  profileTabs.addEventListener("keydown", (event) => {
    const tabs = Array.from(profileTabs.querySelectorAll('[role="tab"]'));
    const currentIndex = tabs.indexOf(event.target);
    if (currentIndex < 0) return;
    let nextIndex;
    if (event.key === "ArrowRight") nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === "ArrowLeft") nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    else return;
    event.preventDefault();
    tabs[nextIndex].focus();
    tabs[nextIndex].click();
  });
  profileCarousel.addEventListener("scroll", updateProfileCarousel, { passive: true });
  profileCarouselPrevious.addEventListener("click", () => {
    profileCarousel.scrollBy({ left: -profileCarousel.clientWidth, behavior: "smooth" });
  });
  profileCarouselNext.addEventListener("click", () => {
    profileCarousel.scrollBy({ left: profileCarousel.clientWidth, behavior: "smooth" });
  });
  profileMediaClose.addEventListener("click", () => profileMediaDialog.close());
  profileMediaDialog.addEventListener("click", (event) => {
    if (event.target === profileMediaDialog) profileMediaDialog.close();
  });
  appendShareIcon(profileShareButton);
  profileShareButton.addEventListener("click", () => {
    if (state.activeProfile) shareProfile(state.activeProfile);
  });
  profileShareCopy.addEventListener("click", copyProfileShareLink);
  profileShareNative.addEventListener("click", shareProfileLink);
  profileShareClose.addEventListener("click", () => profileShareDialog.close());
  profileShareDialog.addEventListener("click", (event) => {
    if (event.target === profileShareDialog) profileShareDialog.close();
  });
  profileMessageButton.addEventListener("click", () => {
    if (state.activeProfile) openMessageDialog(state.activeProfile);
  });
  profileBackButton.addEventListener("click", () => {
    if (state.profileNavigationPushed) {
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("profile");
    window.history.replaceState(null, "", url);
    syncProfileRoute().catch((error) => {
      showNotice(profileDetailNotice, `Could not return to profiles: ${error.message}`, "error");
    });
  });
  window.addEventListener("popstate", () => {
    syncProfileRoute().catch((error) => {
      showNotice(profileDetailNotice, `Could not open this profile: ${error.message}`, "error");
    });
  });
  messageClose.addEventListener("click", () => messageDialog.close());
  messageDialog.addEventListener("click", (event) => {
    if (event.target === messageDialog) messageDialog.close();
  });
  messageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.messageProfile) {
      showNotice(messageNotice, "Choose a profile before starting a message.", "error");
      return;
    }
    const button = messageForm.querySelector('button[type="submit"]');
    button.disabled = true;
    showNotice(messageNotice, "Preparing secure Paystack checkout…");
    try {
      const result = await request(
        `/api/connect/contact/initialize`,
        {
          method: "POST",
          body: {
            profile_id: state.messageProfile.id,
            email: String(messageForm.elements.email.value || "").trim()
          }
        }
      );
      window.location.assign(result.authorization_url);
    } catch (error) {
      showNotice(messageNotice, `Could not start checkout: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  const birthDateInput = signupForm.elements.date_of_birth;
  const memberTypeInput = signupForm.elements.member_type;
  const inviteCodeField = document.querySelector("#connect-invite-code-field");
  const inviteCodeInput = signupForm.elements.invite_code;
  const updateInviteCodeVisibility = () => {
    const ladySignup = memberTypeInput.value === "lady";
    inviteCodeField.hidden = !ladySignup;
    inviteCodeInput.required = ladySignup;
  };
  memberTypeInput.addEventListener("change", updateInviteCodeVisibility);
  updateInviteCodeVisibility();
  const latestAdultDate = new Date();
  latestAdultDate.setUTCFullYear(latestAdultDate.getUTCFullYear() - 18);
  birthDateInput.max = latestAdultDate.toISOString().slice(0, 10);

  completeAuthRedirect()
    .then(() => request("/api/connect/age-gate/status"))
    .then(async (result) => {
      if (result.confirmed) {
        await showAgeGatedContent();
        await verifyIntroductionReturn();
        return;
      }
      ageGate.hidden = false;
      content.hidden = true;
    })
    .catch((error) => showNotice(notice, `Ladies Connect is unavailable: ${error.message}`, "error"));
})();
