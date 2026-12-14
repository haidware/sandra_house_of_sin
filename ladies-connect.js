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
  const signupForm = document.querySelector("#connect-signup-form");
  const loginForm = document.querySelector("#connect-login-form");
  const authForms = document.querySelector("#connect-auth-forms");
  const dashboard = document.querySelector("#connect-member-dashboard");
  const profileForm = document.querySelector("#connect-profile-form");
  const profileKinks = document.querySelector("#connect-profile-kinks");
  const profileMediaGrid = document.querySelector("#connect-member-media-grid");
  const chatPanel = document.querySelector("#connect-chat-panel");
  const chatMessages = document.querySelector("#connect-chat-messages");
  const chatForm = document.querySelector("#connect-chat-form");
  const state = {
    account: null,
    kinks: [],
    profiles: [],
    posts: [],
    chatUserId: "",
    chatAlias: ""
  };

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

  function requireMemberAction(message = "Register or sign in to join the conversation.") {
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

  async function reportMember(userId) {
    if (!requireMemberAction()) return;
    const details = window.prompt("Briefly tell the moderators why you are reporting this member.");
    if (details === null) return;
    await request(`/api/connect/members/${encodeURIComponent(userId)}/report`, {
      method: "POST",
      body: { reason: "other", details: details.trim().slice(0, 1000) }
    });
    showNotice(accountNotice, "Report sent to the moderators.", "success");
  }

  async function blockMember(userId) {
    if (!requireMemberAction()) return;
    if (!window.confirm("Block this member? You will no longer be able to chat with each other.")) return;
    await request(`/api/connect/members/${encodeURIComponent(userId)}/block`, { method: "POST" });
    showNotice(accountNotice, "Member blocked.", "success");
    if (state.chatUserId === userId) {
      chatPanel.hidden = true;
      state.chatUserId = "";
    }
    await loadThreads();
  }

  function createProfileCard(profile) {
    const card = element("article", "connect-profile-card");
    const media = element("div", "connect-profile-media");
    if (profile.thumbnail_url) {
      const image = document.createElement("img");
      image.src = profile.thumbnail_url;
      image.alt = `Approved non-identifying photo for ${profile.alias}`;
      image.loading = "lazy";
      media.append(image);
    } else {
      media.append(element("span", "connect-profile-placeholder", "Non-identifying media coming soon"));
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
    const chat = element("button", "button button-gold", "Chat");
    chat.type = "button";
    chat.addEventListener("click", () => {
      if (!requireMemberAction("Register and confirm your email before chatting with members.")) return;
      openChat(profile.id, profile.alias).catch((error) => {
        showNotice(accountNotice, `Could not open this chat: ${error.message}`, "error");
      });
    });
    actions.append(chat);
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
        : "There are no approved public profiles yet. Please check back soon."));
      return;
    }
    for (const profile of matches) profileGrid.append(createProfileCard(profile));
  }

  async function loadProfiles() {
    profileGrid.replaceChildren(element("p", "connect-empty", "Loading approved profiles…"));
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
      if (state.account && comment.author_id !== state.account.member.user_id) {
        const actions = element("div", "connect-member-actions");
        const report = element("button", "connect-text-button", "Report");
        report.type = "button";
        report.addEventListener("click", () => reportMember(comment.author_id).catch((error) => {
          showNotice(communityNotice, error.message, "error");
        }));
        const block = element("button", "connect-text-button", "Block");
        block.type = "button";
        block.addEventListener("click", () => blockMember(comment.author_id).catch((error) => {
          showNotice(communityNotice, error.message, "error");
        }));
        actions.append(report, block);
        row.append(actions);
      }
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
      card.append(element("p", "connect-private-note", "Your account must be approved before you can comment."));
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
        communityFeed.append(element("p", "connect-empty", "There are no approved community topics yet."));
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
      card.append(element("p", "", `${item.media_type === "photo" ? "Photo" : "Video"} · ${item.moderation_status}`));
      if (item.moderation_status === "approved") {
        const preview = item.media_type === "photo"
          ? document.createElement("img")
          : document.createElement("video");
        preview.src = item.signed_url;
        if (preview instanceof HTMLVideoElement) {
          preview.controls = true;
          preview.playsInline = true;
        } else {
          preview.alt = "Approved non-identifying profile photo";
        }
        card.append(preview);
      } else {
        card.append(element("p", "connect-private-note", "Private until a moderator reviews it."));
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
    profileForm.elements.adventure_story.value = profile.biography || "";
    profileForm.elements.is_visible.checked = Boolean(profile.is_visible);
    renderKinkOptions(profileKinks, result.interest_ids || []);
    renderProfileMedia(result.media || []);
  }

  async function openChat(userId, alias) {
    state.chatUserId = userId;
    state.chatAlias = alias;
    document.querySelector("#connect-chat-alias").textContent = alias;
    chatPanel.hidden = false;
    await loadChatMessages();
    await loadThreads();
    document.querySelector("#connect-chat-panel").scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  async function loadChatMessages() {
    if (!state.chatUserId) return;
    const result = await request(`/api/connect/chat?with=${encodeURIComponent(state.chatUserId)}`);
    chatMessages.replaceChildren();
    for (const message of result.messages || []) {
      const mine = message.sender_id === state.account.member.user_id;
      const row = element("article", `connect-chat-message${mine ? " is-mine" : ""}`);
      row.append(element("p", "", message.body));
      row.append(element("time", "", new Date(message.created_at).toLocaleString()));
      chatMessages.append(row);
    }
    if (!result.messages || !result.messages.length) {
      chatMessages.append(element("p", "connect-empty", "Start a respectful conversation."));
    }
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  async function loadThreads() {
    if (!state.account || !state.account.email_confirmed
      || state.account.member.status !== "approved") return;
    const target = document.querySelector("#connect-chat-threads");
    try {
      const result = await request("/api/connect/chat/threads");
      target.replaceChildren();
      if (!result.threads || !result.threads.length) {
        target.append(element("p", "connect-private-note", "Your chats will appear here."));
        return;
      }
      for (const thread of result.threads) {
        const button = element("button", "connect-thread-button");
        button.type = "button";
        button.append(element("strong", "", thread.alias));
        button.append(element("span", "", thread.last_message));
        button.addEventListener("click", () => openChat(thread.user_id, thread.alias).catch((error) => {
          showNotice(accountNotice, error.message, "error");
        }));
        target.append(button);
      }
    } catch (error) {
      showNotice(accountNotice, `Could not load your chats: ${error.message}`, "error");
    }
  }

  async function loadAccount() {
    try {
      const result = await request("/api/connect/auth/session");
      if (!result.authenticated) {
        state.account = null;
        authForms.hidden = false;
        dashboard.hidden = true;
        return;
      }
      state.account = result;
      authForms.hidden = true;
      dashboard.hidden = false;
      document.querySelector("#connect-member-alias").textContent =
        result.member.profile && result.member.profile.display_name || "Member";
      const memberStatus = result.member.member_type === "lady" && result.member.status !== "approved"
        ? "Your lady account and profile are awaiting moderator approval. Your email and exact age are private."
        : result.member.status === "approved"
          ? "Your adult member account is active. Real names, exact ages and locations are never public."
          : "Your account is awaiting moderator review.";
      document.querySelector("#connect-member-status").textContent = result.email_confirmed
        ? memberStatus
        : "Confirm your email using the link we sent before commenting or chatting.";
      const isLady = result.member.member_type === "lady";
      document.querySelector("#connect-lady-tools").hidden = !isLady;
      if (isLady) await loadMemberProfile();
      await Promise.all([loadThreads(), loadPosts()]);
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
    showNotice(accountNotice, "Media uploaded privately for moderator review.", "success");
  }

  function renderProfileGallery(items, alias) {
    dialogMedia.replaceChildren();
    if (!items.length) {
      dialogMedia.append(element("p", "connect-empty", "No approved media is available."));
      return;
    }
    for (const item of items) {
      if (item.media_type === "photo") {
        const image = document.createElement("img");
        image.src = item.signed_url;
        image.alt = `Approved non-identifying photo for ${alias}`;
        image.loading = "lazy";
        dialogMedia.append(image);
      } else {
        const video = document.createElement("video");
        video.src = item.signed_url;
        video.controls = true;
        video.preload = "metadata";
        video.playsInline = true;
        video.setAttribute("aria-label", `Approved non-identifying video for ${alias}`);
        dialogMedia.append(video);
      }
    }
  }

  async function openProfileGallery(profile) {
    dialogTitle.textContent = profile.alias;
    dialogMedia.replaceChildren(element("p", "connect-empty", "Loading approved profile media…"));
    profileDialog.showModal();
    const result = await request(`/api/connect/profiles/${encodeURIComponent(profile.id)}/media`);
    renderProfileGallery(result.media || [], profile.alias);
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
          adult_confirmed: form.get("adult_confirmed") === "on"
        }
      });
      if (result.needs_email_confirmation) {
        showNotice(accountNotice, "Registration received. Check your email and confirm your address, then sign in.", "success");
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
          is_visible: profileForm.elements.is_visible.checked
        }
      });
      await loadAccount();
      showNotice(accountNotice, "Profile saved. Changes are hidden until reviewed by a moderator.", "success");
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
      showNotice(accountNotice, "Topic submitted. It will appear after moderator review.", "success");
    } catch (error) {
      showNotice(accountNotice, `Could not submit the topic: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  chatForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!state.chatUserId) return;
    const button = chatForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await request(`/api/connect/chat?with=${encodeURIComponent(state.chatUserId)}`, {
        method: "POST",
        body: { body: String(chatForm.elements.body.value || "").trim() }
      });
      chatForm.reset();
      await Promise.all([loadChatMessages(), loadThreads()]);
    } catch (error) {
      showNotice(accountNotice, `Could not send your message: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  document.querySelector("#connect-chat-block").addEventListener("click", () => {
    if (state.chatUserId) blockMember(state.chatUserId).catch((error) => {
      showNotice(accountNotice, error.message, "error");
    });
  });
  document.querySelector("#connect-chat-report").addEventListener("click", () => {
    if (state.chatUserId) reportMember(state.chatUserId).catch((error) => {
      showNotice(accountNotice, error.message, "error");
    });
  });
  document.querySelector("#connect-logout").addEventListener("click", async () => {
    try {
      await request("/api/connect/auth/logout", { method: "POST", body: {} });
      state.account = null;
      dashboard.hidden = true;
      authForms.hidden = false;
      chatPanel.hidden = true;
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
