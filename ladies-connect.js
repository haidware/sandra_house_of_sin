(() => {
  const client = window.sandraSupabase;
  const notice = document.querySelector("#connect-notice");
  const authPanel = document.querySelector("#connect-auth");
  const application = document.querySelector("#connect-application");
  const pendingPanel = document.querySelector("#connect-pending");
  const dashboard = document.querySelector("#connect-dashboard");
  const signupForm = document.querySelector("#connect-signup-form");
  const signinForm = document.querySelector("#connect-signin-form");
  const profileForm = document.querySelector("#connect-profile-form");
  const mediaForm = document.querySelector("#connect-media-form");
  const discoverGrid = document.querySelector("#connect-profile-grid");
  const favoritesGrid = document.querySelector("#connect-favorites-grid");
  const connectionList = document.querySelector("#connect-connections-list");
  const messageList = document.querySelector("#connect-message-list");
  const maximumPhotoBytes = 10 * 1024 * 1024;
  const maximumVideoBytes = 50 * 1024 * 1024;
  const state = {
    user: null,
    member: null,
    profile: null,
    interests: [],
    favorites: new Set(),
    connections: [],
    activeConnection: null,
    loadedMemberId: null
  };

  function showNotice(message, type = "") {
    notice.textContent = message;
    notice.className = `connect-notice${type ? ` is-${type}` : ""}`;
  }

  function requireClient() {
    if (!client) {
      showNotice("Ladies Connect is not configured yet. Ask the site administrator to finish the Supabase setup.", "error");
      authPanel.hidden = true;
      return false;
    }
    return true;
  }

  function errorMessage(error) {
    return error && typeof error.message === "string"
      ? error.message
      : "Something went wrong. Please try again.";
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function setEmpty(container, message) {
    container.replaceChildren(element("p", "connect-empty", message));
  }

  function clearApplication() {
    state.user = null;
    state.member = null;
    state.profile = null;
    state.interests = [];
    state.favorites.clear();
    state.connections = [];
    state.activeConnection = null;
    state.loadedMemberId = null;
    authPanel.hidden = false;
    application.hidden = true;
    pendingPanel.hidden = true;
    dashboard.hidden = true;
    signupForm.hidden = false;
  }

  function calculateAge(dateOfBirth) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth || "")) return 0;
    const birth = new Date(`${dateOfBirth}T00:00:00.000Z`);
    if (Number.isNaN(birth.getTime()) || birth.toISOString().slice(0, 10) !== dateOfBirth) return 0;
    const today = new Date();
    let age = today.getUTCFullYear() - birth.getUTCFullYear();
    if (
      today.getUTCMonth() < birth.getUTCMonth()
      || (today.getUTCMonth() === birth.getUTCMonth() && today.getUTCDate() < birth.getUTCDate())
    ) age -= 1;
    return age;
  }

  async function loadMember() {
    const { data: result, error } = await client
      .from("connect_members")
      .select("user_id,member_type,date_of_birth,status,age_verified")
      .eq("user_id", state.user.id)
      .maybeSingle();
    if (error) throw error;
    if (!result) {
      throw new Error("Your account is not registered for Ladies Connect. The administrator must apply the Ladies Connect database migration before new members can join.");
    }
    state.member = result;
    state.loadedMemberId = result.user_id;
    application.hidden = false;
    authPanel.hidden = true;
    document.querySelector("#connect-member-type").textContent =
      result.member_type === "lady" ? "LADIES CONNECT · YOUR SPACE" : "LADIES CONNECT · ADULT MEMBER";
    document.querySelector("#connect-welcome").textContent =
      `Welcome, ${state.user.user_metadata?.connect_display_name || state.user.email || "member"}`;

    if (result.status !== "approved" || !result.age_verified || calculateAge(result.date_of_birth) < 18) {
      const canPrepareProfile = result.member_type === "lady" && result.status === "pending";
      dashboard.hidden = !canPrepareProfile;
      pendingPanel.hidden = false;
      document.querySelector("#connect-pending-title").textContent =
        result.status === "rejected" ? "Your application was not approved"
          : result.status === "suspended" ? "Your account is currently suspended"
            : "Your account is under review";
      document.querySelector("#connect-pending-copy").textContent =
        result.status === "rejected"
          ? "Please contact the site administrator if you believe this decision was made in error."
          : result.status === "suspended"
            ? "Discovery and messaging are unavailable while your account is suspended. Contact the site administrator for assistance."
            : "An administrator will review your account and verify that you are an adult. Discovery and messaging unlock after approval.";
      if (canPrepareProfile) {
        document.querySelector("#connect-stats").hidden = true;
        document.querySelector("#connect-tabs").hidden = true;
        document.querySelector("#discover").hidden = true;
        document.querySelector("#favorites").hidden = true;
        document.querySelector("#connections").hidden = true;
        document.querySelector("#lady-profile").hidden = false;
        document.querySelector("#connect-profile-tab").hidden = true;
        await loadInterests();
        await loadOwnProfile();
        await loadMedia();
      }
      return;
    }

    pendingPanel.hidden = true;
    dashboard.hidden = false;
    document.querySelector("#connect-stats").hidden = false;
    document.querySelector("#connect-tabs").hidden = false;
    document.querySelector("#discover").hidden = false;
    document.querySelector("#favorites").hidden = false;
    document.querySelector("#connections").hidden = false;
    await loadInterests();
    if (result.member_type === "lady") {
      document.querySelector("#lady-profile").hidden = false;
      document.querySelector("#connect-profile-tab").hidden = false;
      await loadOwnProfile();
      await loadMedia();
    } else {
      document.querySelector("#lady-profile").hidden = true;
      document.querySelector("#connect-profile-tab").hidden = true;
    }
    await Promise.all([loadFavorites(), loadStats(), loadConnections()]);
    await loadProfiles();
  }

  async function loadInterests() {
    const { data, error } = await client
      .from("connect_interests")
      .select("id,name,sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    state.interests = data || [];
    renderInterests();
  }

  function renderInterests(selectedIds = []) {
    const interestList = document.querySelector("#connect-interest-list");
    const selected = new Set(selectedIds);
    interestList.replaceChildren();
    if (!state.interests.length) {
      setEmpty(interestList, "The admin team has not added any interests yet.");
    }
    for (const interest of state.interests) {
      const label = element("label", "connect-interest-option");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "interest_id";
      checkbox.value = interest.id;
      checkbox.checked = selected.has(interest.id);
      label.append(checkbox, element("span", "", interest.name));
      interestList.append(label);
    }

    const filter = document.querySelector('#connect-filters select[name="interest"]');
    const previousValue = filter.value;
    filter.replaceChildren(new Option("All interests", ""));
    for (const interest of state.interests) filter.add(new Option(interest.name, interest.id));
    if (state.interests.some((interest) => interest.id === previousValue)) filter.value = previousValue;
  }

  async function loadOwnProfile() {
    const [{ data: profile, error: profileError }, { data: selected, error: interestError }, { data: contact, error: contactError }] = await Promise.all([
      client.from("connect_profiles").select("user_id,display_name,location,biography,moderation_status,is_visible").eq("user_id", state.user.id).maybeSingle(),
      client.from("connect_profile_interests").select("interest_id").eq("user_id", state.user.id),
      client.from("connect_contact_preferences").select("whatsapp_enabled,whatsapp_number").eq("user_id", state.user.id).maybeSingle()
    ]);
    if (profileError) throw profileError;
    if (interestError) throw interestError;
    if (contactError) throw contactError;
    if (!profile) throw new Error("Could not load your profile. Please contact the site administrator.");
    state.profile = profile;
    profileForm.elements.display_name.value = profile.display_name;
    profileForm.elements.location.value = profile.location;
    profileForm.elements.biography.value = profile.biography;
    profileForm.elements.is_visible.checked = profile.is_visible;
    profileForm.elements.whatsapp_enabled.checked = Boolean(contact?.whatsapp_enabled);
    profileForm.elements.whatsapp_number.value = contact?.whatsapp_number || "";
    renderInterests((selected || []).map((item) => item.interest_id));
  }

  async function loadMedia() {
    const target = document.querySelector("#connect-my-media");
    const { data, error } = await client
      .from("connect_media")
      .select("id,media_type,object_path,moderation_status,created_at")
      .eq("user_id", state.user.id)
      .order("created_at", { ascending: true });
    if (error) throw error;
    target.replaceChildren();
    if (!data || !data.length) {
      setEmpty(target, "Your uploaded media will appear here while it is reviewed.");
      return;
    }
    for (const media of data) {
      const card = element("article", "connect-media-item");
      const { data: signed, error: signedError } = await client.storage
        .from("ladies-connect-media")
        .createSignedUrl(media.object_path, 300);
      if (signedError) throw signedError;
      const preview = media.media_type === "photo"
        ? document.createElement("img")
        : document.createElement("video");
      preview.src = signed.signedUrl;
      preview.alt = media.media_type === "photo" ? "Your profile photo" : "Your introduction video";
      if (preview instanceof HTMLVideoElement) {
        preview.controls = true;
        preview.preload = "metadata";
        preview.playsInline = true;
      }
      card.append(preview, element("p", "", `${media.media_type === "photo" ? "Photo" : "Introduction video"} · ${media.moderation_status}`));
      const remove = element("button", "", "Remove media");
      remove.type = "button";
      remove.addEventListener("click", () => removeMedia(media));
      card.append(remove);
      target.append(card);
    }
  }

  async function removeMedia(media) {
    showNotice("Removing media…");
    const { error } = await client.from("connect_media").delete().eq("id", media.id).eq("user_id", state.user.id);
    if (error) throw error;
    const { error: storageError } = await client.storage
      .from("ladies-connect-media")
      .remove([media.object_path]);
    if (storageError) throw storageError;
    await loadMedia();
    showNotice("Media removed.", "success");
  }

  function validateMedia(file, type) {
    const allowed = type === "photo"
      ? ["image/jpeg", "image/png", "image/webp"]
      : ["video/mp4", "video/webm"];
    const maxSize = type === "photo" ? maximumPhotoBytes : maximumVideoBytes;
    if (!allowed.includes(file.type)) {
      throw new Error(type === "photo" ? "Choose a JPG, PNG or WebP photo." : "Choose an MP4 or WebM introduction video.");
    }
    if (!file.size || file.size > maxSize) {
      throw new Error(type === "photo" ? "Each photo must be 10 MB or smaller." : "The introduction video must be 50 MB or smaller.");
    }
  }

  async function uploadMedia(file, type) {
    validateMedia(file, type);
    const extension = file.type === "image/jpeg" ? "jpg"
      : file.type === "image/png" ? "png"
        : file.type === "image/webp" ? "webp"
          : file.type === "video/mp4" ? "mp4" : "webm";
    const objectPath = `${state.user.id}/${crypto.randomUUID()}.${extension}`;
    const { error: uploadError } = await client.storage
      .from("ladies-connect-media")
      .upload(objectPath, file, { contentType: file.type, upsert: false });
    if (uploadError) throw uploadError;
    const { error: recordError } = await client.from("connect_media").insert({
      user_id: state.user.id,
      media_type: type,
      object_path: objectPath,
      moderation_status: "pending"
    });
    if (recordError) {
      const { error: cleanupError } = await client.storage
        .from("ladies-connect-media")
        .remove([objectPath]);
      if (cleanupError) {
        throw new Error(`${recordError.message} The uploaded file could not be cleaned up; contact the site administrator.`);
      }
      throw recordError;
    }
  }

  async function saveProfile(event) {
    event.preventDefault();
    const formData = new FormData(profileForm);
    const values = {
      display_name: String(formData.get("display_name") || "").trim(),
      location: String(formData.get("location") || "").trim(),
      biography: String(formData.get("biography") || "").trim(),
      is_visible: formData.get("is_visible") === "on"
    };
    if (!values.display_name || !values.location) {
      showNotice("Enter a display name and location.", "error");
      return;
    }
    if (formData.get("whatsapp_enabled") === "on") {
      const number = String(formData.get("whatsapp_number") || "").replace(/[\s()-]/g, "");
      if (!/^\+?[1-9]\d{7,14}$/.test(number)) {
        showNotice("Enter a valid WhatsApp number or turn off WhatsApp contact.", "error");
        return;
      }
      values.whatsapp_number = number;
    } else {
      values.whatsapp_number = "";
    }
    showNotice("Saving your profile…");
    const { data: savedProfile, error: profileError } = await client
      .from("connect_profiles")
      .update({
        display_name: values.display_name,
        location: values.location,
        biography: values.biography,
        is_visible: values.is_visible
      })
      .eq("user_id", state.user.id)
      .select("moderation_status,is_visible")
      .single();
    if (profileError) throw profileError;

    const selectedIds = [...profileForm.querySelectorAll('input[name="interest_id"]:checked')]
      .map((input) => input.value);
    const { error: deleteInterestsError } = await client
      .from("connect_profile_interests")
      .delete()
      .eq("user_id", state.user.id);
    if (deleteInterestsError) throw deleteInterestsError;
    if (selectedIds.length) {
      const { error: insertInterestsError } = await client
        .from("connect_profile_interests")
        .insert(selectedIds.map((interestId) => ({ user_id: state.user.id, interest_id: interestId })));
      if (insertInterestsError) throw insertInterestsError;
    }

    const { error: contactError } = await client
      .from("connect_contact_preferences")
      .upsert({
        user_id: state.user.id,
        whatsapp_enabled: formData.get("whatsapp_enabled") === "on",
        whatsapp_number: values.whatsapp_number
      }, { onConflict: "user_id" });
    if (contactError) throw contactError;
    state.profile = { ...state.profile, ...values, ...savedProfile };
    showNotice(savedProfile.moderation_status === "pending"
      ? "Profile saved and hidden while the admin team reviews your updated details. New photos and video are reviewed separately."
      : "Profile saved. New photos and video also need media approval.", "success");
  }

  async function recordProfileView(profileId) {
    const { error } = await client.rpc("connect_record_profile_view", { profile_user_id: profileId });
    if (error && !/cannot be viewed|not available/i.test(error.message)) throw error;
  }

  async function loadProfiles() {
    discoverGrid.replaceChildren(element("p", "connect-empty", "Loading approved profiles…"));
    const form = document.querySelector("#connect-filters");
    const location = String(form.elements.location.value || "").trim();
    const interestId = form.elements.interest.value || null;
    const { data, error } = await client.rpc("connect_discover_profiles", {
      p_location: location,
      p_interest: interestId,
      p_saved_only: false
    });
    if (error) throw error;
    if (!data || !data.length) {
      setEmpty(discoverGrid, "No profiles match those filters yet. Try another location or interest, or check back later.");
      return;
    }

    discoverGrid.replaceChildren();
    const cards = await Promise.all(data.map((profile) => createProfileCard(profile)));
    for (const card of cards) discoverGrid.append(card);
    if ("IntersectionObserver" in window) {
      const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          observer.unobserve(entry.target);
          recordProfileView(entry.target.dataset.profileId).catch((error) => {
            showNotice(`Could not record profile view: ${errorMessage(error)}`, "error");
          });
        }
      }, { threshold: 0.6 });
      for (const card of cards) observer.observe(card);
    }
  }

  async function signedUrl(objectPath) {
    if (!objectPath) return "";
    const { data, error } = await client.storage
      .from("ladies-connect-media")
      .createSignedUrl(objectPath, 300);
    if (error) throw error;
    return data.signedUrl;
  }

  async function createProfileCard(profile) {
    const card = element("article", "connect-profile-card");
    card.dataset.profileId = profile.user_id;
    const media = element("div", "connect-profile-media");
    const photoUrl = await signedUrl(profile.photo_path);
    if (photoUrl) {
      const image = document.createElement("img");
      image.src = photoUrl;
      image.alt = `${profile.display_name}'s approved profile photo`;
      image.loading = "lazy";
      media.append(image);
    }
    const videoUrl = await signedUrl(profile.intro_video_path);
    if (videoUrl) {
      const video = document.createElement("video");
      video.src = videoUrl;
      video.controls = true;
      video.preload = "none";
      video.playsInline = true;
      video.setAttribute("aria-label", `${profile.display_name}'s introduction video`);
      media.append(video);
    }
    if (profile.is_featured) media.append(element("span", "connect-featured", "Featured"));
    const content = element("div", "connect-profile-copy");
    content.append(element("h4", "", profile.display_name || "Member"));
    content.append(element(
      "p",
      "connect-profile-meta",
      [profile.age ? `${profile.age}` : "", profile.location].filter(Boolean).join(" · ")
    ));
    content.append(element("p", "", profile.biography || "A member of Sandra's House of Sin."));
    const tags = element("div", "connect-tags");
    for (const interest of profile.interests || []) tags.append(element("span", "", interest));
    content.append(tags);

    const actions = element("div", "connect-card-actions");
    const favorite = element("button", "", state.favorites.has(profile.user_id) ? "Saved" : "Save");
    favorite.type = "button";
    favorite.dataset.action = "favorite";
    favorite.classList.toggle("is-favorite", state.favorites.has(profile.user_id));
    favorite.addEventListener("click", () => toggleFavorite(profile.user_id, favorite)
      .catch((error) => showNotice(errorMessage(error), "error")));
    const pass = element("button", "", "Pass");
    pass.type = "button";
    pass.dataset.action = "pass";
    pass.addEventListener("click", () => applyDiscoveryAction(profile.user_id, "pass")
      .catch((error) => showNotice(errorMessage(error), "error")));
    const like = element("button", "", "Like · request");
    like.type = "button";
    like.dataset.action = "like";
    like.addEventListener("click", () => applyDiscoveryAction(profile.user_id, "like")
      .catch((error) => showNotice(errorMessage(error), "error")));
    const block = element("button", "", "Block");
    block.type = "button";
    block.dataset.action = "block";
    block.addEventListener("click", () => blockMember(profile.user_id)
      .catch((error) => showNotice(errorMessage(error), "error")));
    actions.append(favorite, pass, like, block);
    content.append(actions);

    const reportDetails = document.createElement("details");
    reportDetails.className = "connect-card-report";
    reportDetails.append(element("summary", "", "Report this profile"));
    const reportForm = element("form", "connect-report-form");
    const reason = document.createElement("select");
    reason.name = "reason";
    for (const [value, label] of [
      ["harassment", "Harassment or unsafe behaviour"],
      ["underage", "Possible underage account"],
      ["fake_profile", "Fake or misleading profile"],
      ["inappropriate_media", "Inappropriate profile media"],
      ["other", "Other concern"]
    ]) reason.add(new Option(label, value));
    const details = document.createElement("textarea");
    details.name = "details";
    details.maxLength = 1000;
    details.rows = 3;
    details.placeholder = "Optional details for the moderation team";
    const submitReport = element("button", "", "Send private report");
    submitReport.type = "submit";
    reportForm.append(reason, details, submitReport);
    reportForm.addEventListener("submit", (event) => {
      submitReportForm(event, profile.user_id, reportForm)
        .catch((error) => showNotice(`Could not submit report: ${errorMessage(error)}`, "error"));
    });
    reportDetails.append(reportForm);
    content.append(reportDetails);
    card.append(media, content);

    let startX = null;
    card.addEventListener("pointerdown", (event) => {
      if (event.target.closest("button, a, input, select, textarea, video, summary")) return;
      startX = event.clientX;
    });
    card.addEventListener("pointerup", (event) => {
      if (startX === null) return;
      const delta = event.clientX - startX;
      startX = null;
      if (Math.abs(delta) < 100) return;
      card.classList.add(delta > 0 ? "is-swiping-right" : "is-swiping-left");
      window.setTimeout(() => {
        applyDiscoveryAction(profile.user_id, delta > 0 ? "like" : "pass")
          .catch((error) => showNotice(errorMessage(error), "error"));
      }, 120);
    });
    card.addEventListener("pointercancel", () => { startX = null; });
    return card;
  }

  async function applyDiscoveryAction(profileId, action) {
    const { data, error } = await client.rpc("connect_discovery_action", {
      profile_user_id: profileId,
      action
    });
    if (error) throw error;
    if (action === "like") {
      const result = Array.isArray(data) ? data[0] : data;
      showNotice(result?.matched
        ? "It's a mutual connection. You can now message each other."
        : "Connection request sent. The profile owner can accept or decline.", "success");
      await loadConnections();
      await loadStats();
    }
    await loadProfiles();
  }

  async function toggleFavorite(profileId, button) {
    const isSaved = state.favorites.has(profileId);
    const query = client.from("connect_favorites");
    const result = isSaved
      ? await query.delete().eq("viewer_id", state.user.id).eq("profile_id", profileId)
      : await query.insert({ viewer_id: state.user.id, profile_id: profileId });
    if (result.error) throw result.error;
    if (isSaved) state.favorites.delete(profileId);
    else state.favorites.add(profileId);
    button.textContent = isSaved ? "Save" : "Saved";
    button.classList.toggle("is-favorite", !isSaved);
    await loadFavoriteProfiles();
  }

  async function submitReportForm(event, targetId, form) {
    event.preventDefault();
    const data = new FormData(form);
    const { error } = await client.rpc("connect_submit_report", {
      reported_user_id: targetId,
      report_reason: String(data.get("reason") || ""),
      report_details: String(data.get("details") || "").trim()
    });
    if (error) throw error;
    form.reset();
    showNotice("Report sent privately to the moderation team. Thank you.", "success");
  }

  async function loadFavorites() {
    const { data, error } = await client
      .from("connect_favorites")
      .select("profile_id")
      .eq("viewer_id", state.user.id);
    if (error) throw error;
    state.favorites = new Set((data || []).map((item) => item.profile_id));
    await loadFavoriteProfiles();
  }

  async function loadFavoriteProfiles() {
    if (!state.user || !state.member || state.member.status !== "approved") return;
    if (!state.favorites.size) {
      setEmpty(favoritesGrid, "Profiles you save will appear here.");
      return;
    }
    const { data, error } = await client.rpc("connect_discover_profiles", {
      p_location: "",
      p_interest: null,
      p_saved_only: true
    });
    if (error) throw error;
    const savedProfiles = (data || []).filter((profile) => state.favorites.has(profile.user_id));
    if (!savedProfiles.length) {
      setEmpty(favoritesGrid, "Your saved profiles are not currently available.");
      return;
    }
    favoritesGrid.replaceChildren();
    const cards = await Promise.all(savedProfiles.map((profile) => createProfileCard(profile)));
    for (const card of cards) favoritesGrid.append(card);
  }

  async function blockMember(profileId) {
    const confirmed = window.confirm("Block this member? You will no longer see their profile or be able to connect or message them.");
    if (!confirmed) return;
    const { error } = await client.rpc("connect_block_member", { blocked_user_id: profileId });
    if (error) throw error;
    await Promise.all([loadProfiles(), loadConnections(), loadStats()]);
    showNotice("Member blocked. You can no longer see or contact each other through Ladies Connect.", "success");
  }

  async function loadStats() {
    const { data, error } = await client.rpc("connect_dashboard_stats");
    if (error) throw error;
    const stats = data || {};
    document.querySelector("#stat-views").textContent = String(stats.profile_views || 0);
    document.querySelector("#stat-likes").textContent = String(stats.likes_received || 0);
    document.querySelector("#stat-connections").textContent = String(stats.accepted_connections || 0);
    document.querySelector("#stat-messages").textContent = String(stats.messages || 0);
  }

  async function loadConnections() {
    const { data, error } = await client.rpc("connect_my_connections");
    if (error) throw error;
    state.connections = data || [];
    connectionList.replaceChildren();
    if (!state.connections.length) {
      setEmpty(connectionList, "No connection requests yet. You can like profiles to start a conversation request.");
      return;
    }
    for (const connection of state.connections) {
      const card = element("article", "connect-connection-card");
      const isIncoming = connection.status === "pending" && connection.requested_by !== state.user.id;
      const statusText = connection.status === "accepted" ? "Connected"
        : isIncoming ? "Connection request received"
          : connection.status === "pending" ? "Request sent · awaiting response"
            : connection.status.charAt(0).toUpperCase() + connection.status.slice(1);
      card.append(element("h4", "", connection.other_display_name || "Member"));
      card.append(element("p", "", statusText));
      const actions = element("div", "connect-connection-actions");
      if (isIncoming) {
        actions.append(connectionButton("Accept", "accept", () => updateConnection(connection.id, "accept")));
        actions.append(connectionButton("Decline", "decline", () => updateConnection(connection.id, "decline")));
      } else if (connection.status === "pending" && connection.requested_by === state.user.id) {
        actions.append(connectionButton("Withdraw request", "withdraw", () => updateConnection(connection.id, "withdraw")));
      }
      if (connection.status === "accepted") {
        actions.append(connectionButton("Message", "message", () => openMessages(connection)));
        actions.append(connectionButton("WhatsApp", "whatsapp", () => openWhatsApp(connection.other_user_id)));
        actions.append(connectionButton("Block", "block", () => updateConnection(connection.id, "block")));
      } else {
        actions.append(connectionButton("Block", "block", () => updateConnection(connection.id, "block")));
      }
      card.append(actions);
      connectionList.append(card);
    }
  }

  function connectionButton(label, action, callback) {
    const button = element("button", "", label);
    button.type = "button";
    button.dataset.action = action;
    button.addEventListener("click", () => callback().catch((error) => showNotice(errorMessage(error), "error")));
    return button;
  }

  async function updateConnection(connectionId, action) {
    const { error } = await client.rpc("connect_update_connection", {
      connection_id: connectionId,
      action
    });
    if (error) throw error;
    document.querySelector("#connect-chat").hidden = true;
    state.activeConnection = null;
    await Promise.all([loadConnections(), loadStats(), loadProfiles()]);
    showNotice(action === "accept" ? "Connection accepted. Messaging is now available." : "Connection updated.", "success");
  }

  async function openMessages(connection) {
    state.activeConnection = connection;
    document.querySelector("#connect-chat-title").textContent = `Conversation with ${connection.other_display_name}`;
    document.querySelector("#connect-chat").hidden = false;
    await loadMessages();
    document.querySelector("#connect-message-input").focus();
  }

  async function loadMessages() {
    if (!state.activeConnection) return;
    const { data, error } = await client
      .from("connect_messages")
      .select("id,sender_id,body,created_at")
      .eq("connection_id", state.activeConnection.id)
      .order("created_at", { ascending: true })
      .limit(200);
    if (error) throw error;
    messageList.replaceChildren();
    if (!data || !data.length) {
      setEmpty(messageList, "This is the start of your private conversation. Send a respectful message.");
      return;
    }
    for (const message of data) {
      const item = element("article", `connect-message${message.sender_id === state.user.id ? " is-mine" : ""}`);
      item.append(element("span", "", message.body));
      const time = new Date(message.created_at);
      item.append(element("small", "", Number.isNaN(time.getTime()) ? "" : time.toLocaleString()));
      messageList.append(item);
    }
    messageList.scrollTop = messageList.scrollHeight;
  }

  async function sendMessage(event) {
    event.preventDefault();
    if (!state.activeConnection) return;
    const form = event.currentTarget;
    const body = String(new FormData(form).get("body") || "").trim();
    if (!body) return;
    const { error } = await client.from("connect_messages").insert({
      connection_id: state.activeConnection.id,
      sender_id: state.user.id,
      recipient_id: state.activeConnection.other_user_id,
      body
    });
    if (error) throw error;
    form.reset();
    await Promise.all([loadMessages(), loadStats()]);
  }

  async function openWhatsApp(targetId) {
    const { data, error } = await client.rpc("connect_get_whatsapp", { target_user_id: targetId });
    if (error) throw error;
    const digits = String(data || "").replace(/\D/g, "");
    if (!digits) throw new Error("This member has not enabled WhatsApp contact.");
    const confirmed = window.confirm("This member has opted in to WhatsApp sharing for accepted connections. Open a chat with their number?");
    if (confirmed) window.location.assign(`https://wa.me/${digits}`);
  }

  async function handleSignUp(event) {
    event.preventDefault();
    if (!requireClient()) return;
    const formData = new FormData(signupForm);
    const dateOfBirth = String(formData.get("date_of_birth") || "");
    if (calculateAge(dateOfBirth) < 18) {
      showNotice("Ladies Connect is for adults aged 18 and over.", "error");
      return;
    }
    if (formData.get("adult_consent") !== "on") {
      showNotice("Confirm the 18+ and community consent requirements to continue.", "error");
      return;
    }
    const displayName = String(formData.get("display_name") || "").trim();
    showNotice("Creating your account…");
    const { data, error } = await client.auth.signUp({
      email: String(formData.get("email") || "").trim().toLowerCase(),
      password: String(formData.get("password") || ""),
      options: {
        emailRedirectTo: `${window.location.origin}/ladies-connect.html`,
        data: {
          connect_display_name: displayName,
          connect_member_type: String(formData.get("member_type") || ""),
          connect_date_of_birth: dateOfBirth
        }
      }
    });
    if (error) throw error;
    signupForm.reset();
    if (data.session && data.user) {
      state.user = data.user;
      await loadMember();
      showNotice("Your account was created and is awaiting admin review.", "success");
    } else {
      showNotice("Check your email to confirm your account, then sign in. Your application will be reviewed before access is enabled.", "success");
    }
  }

  async function handleSignIn(event) {
    event.preventDefault();
    if (!requireClient()) return;
    const formData = new FormData(signinForm);
    showNotice("Signing in…");
    const { data, error } = await client.auth.signInWithPassword({
      email: String(formData.get("email") || "").trim().toLowerCase(),
      password: String(formData.get("password") || "")
    });
    if (error) throw error;
    state.user = data.user;
    await loadMember();
    signinForm.reset();
    showNotice(state.member.status === "approved"
      ? "Welcome back."
      : "You are signed in. Your account is still under review.", "success");
  }

  async function handleProfileSave(event) {
    try {
      await saveProfile(event);
    } catch (error) {
      showNotice(`Could not save your profile: ${errorMessage(error)}`, "error");
    }
  }

  async function handlePhotoUpload(event) {
    event.preventDefault();
    try {
      const files = [...mediaForm.elements.photos.files];
      if (!files.length) throw new Error("Choose at least one photo.");
      const { data: existing, error } = await client
        .from("connect_media")
        .select("id,media_type,moderation_status")
        .eq("user_id", state.user.id)
        .eq("media_type", "photo")
        .neq("moderation_status", "rejected");
      if (error) throw error;
      if ((existing || []).length + files.length > 5) throw new Error("A profile can have up to five photos, including photos awaiting review.");
      showNotice("Uploading photos…");
      for (const file of files) await uploadMedia(file, "photo");
      mediaForm.elements.photos.value = "";
      await loadMedia();
      showNotice("Photos uploaded and queued for admin review.", "success");
    } catch (error) {
      showNotice(`Could not upload photos: ${errorMessage(error)}`, "error");
    }
  }

  async function handleVideoUpload() {
    try {
      const file = mediaForm.elements.intro_video.files[0];
      if (!file) throw new Error("Choose an introduction video.");
      const { data: existing, error } = await client
        .from("connect_media")
        .select("id")
        .eq("user_id", state.user.id)
        .eq("media_type", "intro_video")
        .neq("moderation_status", "rejected");
      if (error) throw error;
      if (existing && existing.length) throw new Error("Remove the existing introduction video before uploading another.");
      showNotice("Uploading introduction video…");
      await uploadMedia(file, "intro_video");
      mediaForm.elements.intro_video.value = "";
      await loadMedia();
      showNotice("Introduction video uploaded and queued for admin review.", "success");
    } catch (error) {
      showNotice(`Could not upload the video: ${errorMessage(error)}`, "error");
    }
  }

  async function refreshAccount() {
    if (!client) return;
    const { data, error } = await client.auth.getSession();
    if (error) {
      showNotice(`Could not check your account: ${errorMessage(error)}`, "error");
      return;
    }
    if (!data.session) {
      clearApplication();
      return;
    }
    state.user = data.session.user;
    if (state.loadedMemberId === state.user.id) return;
    try {
      await loadMember();
      if (!dashboard.hidden) showNotice("Your approved account is ready.", "success");
    } catch (error) {
      showNotice(`Could not load your account: ${errorMessage(error)}`, "error");
      clearApplication();
    }
  }

  signupForm.addEventListener("submit", (event) => {
    handleSignUp(event).catch((error) => showNotice(`Could not create your account: ${errorMessage(error)}`, "error"));
  });
  signinForm.addEventListener("submit", (event) => {
    handleSignIn(event).catch((error) => showNotice(`Could not sign in: ${errorMessage(error)}`, "error"));
  });
  profileForm.addEventListener("submit", handleProfileSave);
  mediaForm.addEventListener("submit", handlePhotoUpload);
  document.querySelector("#connect-upload-video").addEventListener("click", handleVideoUpload);
  document.querySelector("#connect-filters").addEventListener("submit", (event) => {
    event.preventDefault();
    loadProfiles().catch((error) => showNotice(`Could not load profiles: ${errorMessage(error)}`, "error"));
  });
  document.querySelector("#connect-refresh-connections").addEventListener("click", () => {
    Promise.all([loadConnections(), loadStats()])
      .then(() => showNotice("Connections refreshed.", "success"))
      .catch((error) => showNotice(`Could not refresh connections: ${errorMessage(error)}`, "error"));
  });
  document.querySelector("#connect-message-form").addEventListener("submit", (event) => {
    sendMessage(event).catch((error) => showNotice(`Could not send message: ${errorMessage(error)}`, "error"));
  });
  document.querySelector("#connect-chat-close").addEventListener("click", () => {
    document.querySelector("#connect-chat").hidden = true;
    state.activeConnection = null;
  });
  document.querySelector("#connect-reset-password").addEventListener("click", async () => {
    if (!requireClient()) return;
    const email = String(signinForm.elements.email.value || "").trim().toLowerCase();
    if (!email) {
      showNotice("Enter the email address for your account first.", "error");
      return;
    }
    try {
      const { error } = await client.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/ladies-connect.html`
      });
      if (error) throw error;
      showNotice("If an account exists for that email, a password reset link is on its way.", "success");
    } catch (error) {
      showNotice(`Could not send reset email: ${errorMessage(error)}`, "error");
    }
  });
  document.querySelector("#connect-signout").addEventListener("click", async () => {
    if (!requireClient()) return;
    try {
      const { error } = await client.auth.signOut();
      if (error) throw error;
      clearApplication();
      showNotice("You have signed out.", "success");
    } catch (error) {
      showNotice(`Could not sign out: ${errorMessage(error)}`, "error");
    }
  });

  if (requireClient()) refreshAccount();
})();
