(() => {
  const ageGate = document.querySelector("#connect-age-gate");
  const ageForm = document.querySelector("#connect-age-form");
  const content = document.querySelector("#connect-content");
  const notice = document.querySelector("#connect-notice");
  const accountNotice = document.querySelector("#connect-account-notice");
  const communityNotice = document.querySelector("#connect-community-notice");
  const filters = document.querySelector("#connect-filters");
  const profileGrid = document.querySelector("#connect-profile-grid");
  const communityFeed = document.querySelector("#connect-community-feed");
  const refreshButton = document.querySelector("#connect-refresh");
  const profileDialog = document.querySelector("#connect-profile-dialog");
  const dialogTitle = document.querySelector("#connect-dialog-title");
  const dialogMedia = document.querySelector("#connect-dialog-media");
  const dialogClose = document.querySelector("#connect-dialog-close");
  const dialogWhatsapp = document.querySelector("#connect-dialog-whatsapp");
  const signupForm = document.querySelector("#connect-signup-form");
  const loginForm = document.querySelector("#connect-login-form");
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
    posts: []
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
    const media = element("div", "connect-profile-media");
    if (profile.thumbnail_url) {
      const image = document.createElement("img");
      image.src = profile.thumbnail_url;
      image.alt = `Profile photo for ${profile.alias}`;
      image.loading = "lazy";
      media.append(image);
    } else {
      media.append(element("span", "connect-profile-placeholder", "Profile photo coming soon"));
    }
    if (profile.is_featured) media.append(element("span", "connect-featured", "Featured"));

    const copy = element("div", "connect-profile-copy");
    copy.append(element("h3", "", profile.alias));
    if (profile.adventure_story) {
      copy.append(element("p", "connect-profile-label", "Her adventure story"));
      copy.append(element("p", "connect-profile-bio", profile.adventure_story));
    }
    if (profile.kinks.length) {
      copy.append(element("p", "connect-profile-label", "Kinks"));
      const tags = element("div", "connect-tags");
      for (const kink of profile.kinks) tags.append(element("span", "", kink));
      copy.append(tags);
    }

    const actions = element("div", "connect-card-actions");
    const gallery = element("button", "button button-outline", "View profile media");
    gallery.type = "button";
    gallery.addEventListener("click", () => openProfileGallery(profile)
      .catch((error) => showNotice(communityNotice, `Could not load this profile: ${error.message}`, "error")));
    actions.append(gallery);
    if (profile.can_message) {
      const message = element("a", "button button-gold", "Message");
      message.href = `/api/connect/profiles/${encodeURIComponent(profile.id)}/message`;
      message.target = "_blank";
      message.rel = "noopener noreferrer";
      actions.append(message);
    }
    copy.append(actions);
    card.append(media, copy);
    return card;
  }

  function renderProfiles() {
    const kinkId = String(new FormData(filters).get("kink") || "");
    const kinkName = state.kinks.find((item) => item.id === kinkId)?.name.toLocaleLowerCase() || "";
    const matches = state.profiles.filter((profile) => !kinkName
      || profile.kinks.some((kink) => kink.toLocaleLowerCase() === kinkName));
    profileGrid.replaceChildren();
    if (!matches.length) {
      profileGrid.append(element("p", "connect-empty", state.profiles.length
        ? "No profiles match that kink. Try another selection."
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
      showNotice(communityNotice, `Could not load profiles: ${error.message}`, "error");
    } finally {
      refreshButton.disabled = false;
    }
  }

  function renderComments(post, container) {
    container.replaceChildren();
    for (const comment of post.comments || []) {
      const row = element("article", "connect-comment");
      const heading = element("div", "connect-comment-heading");
      heading.append(element("strong", "", comment.author_alias));
      heading.append(element("time", "", new Date(comment.created_at).toLocaleString()));
      row.append(heading, element("p", "", comment.body));
      container.append(row);
    }
    if (!post.comments || !post.comments.length) {
      container.append(element("p", "connect-comment-empty", "No comments yet. Start the conversation."));
    }
  }

  function renderPost(post) {
    const card = element("article", "connect-post-card");
    const heading = element("div", "connect-post-heading");
    const author = element("div");
    author.append(element("p", "connect-kicker", "COMMUNITY TOPIC"));
    author.append(element("p", "connect-post-author", post.author_alias));
    heading.append(author, element("time", "", new Date(post.created_at).toLocaleString()));
    card.append(heading, element("h3", "", post.topic), element("p", "connect-post-body", post.body));
    const comments = element("div", "connect-comments");
    renderComments(post, comments);
    card.append(comments);
    if (state.account && state.account.email_confirmed && state.account.member.status === "approved") {
      const form = element("form", "connect-comment-form");
      const input = document.createElement("textarea");
      input.name = "body";
      input.rows = 2;
      input.maxLength = 2500;
      input.required = true;
      input.placeholder = "Add a respectful comment";
      const submit = element("button", "button button-gold", "Comment");
      submit.type = "submit";
      form.append(input, submit);
      form.addEventListener("submit", async (event) => {
        event.preventDefault();
        submit.disabled = true;
        try {
          const result = await request(`/api/connect/posts/${encodeURIComponent(post.id)}/comments`, {
            method: "POST",
            body: { body: input.value.trim() }
          });
          post.comments.push(result.comment);
          renderComments(post, comments);
          input.value = "";
        } catch (error) {
          showNotice(communityNotice, `Could not post your comment: ${error.message}`, "error");
        } finally {
          submit.disabled = false;
        }
      });
      card.append(form);
    } else if (!state.account) {
      const signup = element("a", "connect-signup-prompt", "Register or sign in to comment");
      signup.href = "#join";
      card.append(signup);
    } else {
      card.append(element("p", "connect-private-note", "Confirm your email before commenting."));
    }
    return card;
  }

  async function loadPosts() {
    communityFeed.replaceChildren(element("p", "connect-empty", "Loading community topics…"));
    try {
      const result = await request("/api/connect/posts");
      state.posts = Array.isArray(result.posts) ? result.posts : [];
      communityFeed.replaceChildren();
      if (!state.posts.length) {
        communityFeed.append(element("p", "connect-empty", "There are no community topics yet."));
        return;
      }
      for (const post of state.posts) communityFeed.append(renderPost(post));
    } catch (error) {
      showNotice(communityNotice, `Could not load community topics: ${error.message}`, "error");
    }
  }

  function renderProfileMedia(items) {
    profileMediaGrid.replaceChildren();
    if (!items.length) {
      profileMediaGrid.append(element("p", "connect-empty", "No profile media uploaded."));
      return;
    }
    for (const item of items) {
      const card = element("article", "connect-member-media-card");
      card.append(element("p", "", item.media_type === "photo" ? "Photo" : "Introduction video"));
      const preview = item.media_type === "photo"
        ? document.createElement("img")
        : document.createElement("video");
      preview.src = item.signed_url;
      if (preview instanceof HTMLVideoElement) {
        preview.controls = true;
        preview.playsInline = true;
      } else {
        preview.alt = "Your profile photo";
      }
      card.append(preview);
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
    profileForm.elements.adventure_story.value = profile.biography || "";
    profileForm.elements.is_visible.checked = Boolean(profile.is_visible);
    profileForm.elements.whatsapp_number.value = result.whatsapp_number || "";
    renderKinkOptions(profileKinks, result.interest_ids || []);
    renderProfileMedia(result.media || []);
  }

  async function loadAccount() {
    try {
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
      const memberStatus = "Your account is active. Real names, exact ages and locations are never public.";
      document.querySelector("#connect-member-status").textContent = result.email_confirmed
        ? memberStatus
        : "Confirm your email using the link we sent before commenting.";
      const isLady = result.member.member_type === "lady";
      document.querySelector("#connect-lady-tools").hidden = !isLady;
      if (isLady) await loadMemberProfile();
      await loadPosts();
    } catch (error) {
      showNotice(accountNotice, `Could not load your account: ${error.message}`, "error");
    }
  }

  async function showAgeGatedContent() {
    ageGate.hidden = true;
    content.hidden = false;
    await Promise.all([loadProfiles(), loadAccount()]);
  }

  async function preparePrivatePhoto(file) {
    if (!file.type.startsWith("image/") || !file.size || file.size > 10 * 1024 * 1024) {
      throw new Error("Choose an image no larger than 10 MB.");
    }
    const bitmap = await createImageBitmap(file);
    try {
      const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext("2d");
      if (!context) throw new Error("This photo could not be prepared privately.");
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (blob) resolve(blob);
          else reject(new Error("Photo metadata could not be removed."));
        }, "image/webp", 0.9);
      });
    } finally {
      bitmap.close();
    }
  }

  async function uploadMemberMedia() {
    if (!requireMemberAction("Sign in to manage profile media.")) return;
    if (!state.account || state.account.member.member_type !== "lady") {
      throw new Error("Only lady accounts can upload profile media.");
    }
    const photos = document.querySelector("#connect-photo-upload");
    const video = document.querySelector("#connect-video-upload");
    const confirmed = document.querySelector("#connect-media-confirmed");
    if ((photos.files.length || video.files.length) && !confirmed.checked) {
      throw new Error("Confirm that the selected media cannot identify you.");
    }
    for (const file of photos.files) {
      const blob = await preparePrivatePhoto(file);
      await request("/api/connect/me/media?type=photo", {
        method: "POST",
        headers: { "Content-Type": "image/webp" },
        body: blob
      });
    }
    if (video.files.length) {
      const file = video.files[0];
      if (!["video/mp4", "video/webm"].includes(file.type) || file.size > 50 * 1024 * 1024) {
        throw new Error("Choose an MP4 or WebM video no larger than 50 MB.");
      }
      await request("/api/connect/me/media?type=intro_video", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file
      });
    }
    photos.value = "";
    video.value = "";
    confirmed.checked = false;
    await loadMemberProfile();
    showNotice(accountNotice, "Your profile media was uploaded.", "success");
  }

  function renderProfileGallery(items, profile) {
    dialogMedia.replaceChildren();
    dialogWhatsapp.hidden = !profile.can_message;
    dialogWhatsapp.href = profile.can_message
      ? `/api/connect/profiles/${encodeURIComponent(profile.id)}/message`
      : "#";
    if (!items.length) {
      dialogMedia.append(element("p", "connect-empty", "No profile media is available."));
      return;
    }
    for (const item of items) {
      if (item.media_type === "photo") {
        const image = document.createElement("img");
        image.src = item.signed_url;
        image.alt = `Profile photo for ${profile.alias}`;
        image.loading = "lazy";
        dialogMedia.append(image);
      } else {
        const video = document.createElement("video");
        video.src = item.signed_url;
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        video.setAttribute("aria-label", `Profile video for ${profile.alias}`);
        dialogMedia.append(video);
      }
    }
  }

  async function openProfileGallery(profile) {
    dialogTitle.textContent = profile.alias;
    dialogMedia.replaceChildren(element("p", "connect-empty", "Loading profile media…"));
    profileDialog.showModal();
    const result = await request(`/api/connect/profiles/${encodeURIComponent(profile.id)}/media`);
    renderProfileGallery(result.media || [], profile);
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

  profileForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = profileForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await request("/api/connect/me/profile", {
        method: "PATCH",
        body: {
          alias: String(profileForm.elements.alias.value || "").trim(),
          adventure_story: String(profileForm.elements.adventure_story.value || "").trim(),
          kink_ids: selectedKinkIds(),
          consent_confirmed: profileForm.elements.consent_confirmed.checked,
          is_visible: profileForm.elements.is_visible.checked,
          whatsapp_number: String(profileForm.elements.whatsapp_number.value || "").trim()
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
      await loadPosts();
      showNotice(accountNotice, "Topic published.", "success");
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
      await loadPosts();
    } catch (error) {
      showNotice(accountNotice, `Could not sign out: ${error.message}`, "error");
    }
  });

  document.querySelector("#connect-upload-media").addEventListener("click", () => {
    const button = document.querySelector("#connect-upload-media");
    button.disabled = true;
    uploadMemberMedia().catch((error) => {
      showNotice(accountNotice, `Could not upload media: ${error.message}`, "error");
    }).finally(() => {
      button.disabled = false;
    });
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
  refreshButton.addEventListener("click", () => loadProfiles());
  document.querySelector("#connect-refresh-community").addEventListener("click", () => loadPosts());
  dialogClose.addEventListener("click", () => profileDialog.close());
  profileDialog.addEventListener("click", (event) => {
    if (event.target === profileDialog) profileDialog.close();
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

  request("/api/connect/age-gate/status")
    .then(async (result) => {
      if (result.confirmed) {
        await showAgeGatedContent();
        return;
      }
      ageGate.hidden = false;
      content.hidden = true;
    })
    .catch((error) => showNotice(notice, `Ladies Connect is unavailable: ${error.message}`, "error"));
})();
