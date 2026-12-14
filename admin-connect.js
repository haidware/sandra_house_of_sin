(() => {
  const interestList = document.querySelector("#connect-admin-interests");
  const interestForm = document.querySelector("#connect-admin-interest-form");
  const refreshButton = document.querySelector("#connect-admin-refresh");
  const memberList = document.querySelector("#connect-admin-lady-members");
  const pendingPostList = document.querySelector("#connect-admin-pending-posts");
  const pendingCommentList = document.querySelector("#connect-admin-pending-comments");
  const openReportList = document.querySelector("#connect-admin-open-reports");
  let connectLoaded = false;
  let interests = [];

  function makeElement(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function makeButton(text, callback, className = "button button-outline") {
    const button = makeElement("button", className, text);
    button.type = "button";
    button.addEventListener("click", () => callback().catch((error) => {
      showNotice(`Ladies Connect action failed: ${error.message}`, "error");
    }));
    return button;
  }

  function setEmpty(container, text) {
    container.replaceChildren(makeElement("p", "connect-admin-empty", text));
  }

  async function loadConnectData() {
    showNotice("Loading Ladies Connect profiles…");
    try {
      const [interestRows, members, community] = await Promise.all([
        adminRequest("/api/admin/connect/interests"),
        adminRequest("/api/admin/connect/members"),
        adminRequest("/api/admin/connect/community")
      ]);
      interests = interestRows || [];
      renderInterests(interests);
      renderMembers(members || []);
      renderCommunityQueue(community || {});
      connectLoaded = true;
      showNotice("Ladies Connect profiles loaded.", "success");
    } catch (error) {
      showNotice(`Could not load Ladies Connect profiles: ${error.message}`, "error");
    }
  }

  function renderInterests(rows) {
    interestList.replaceChildren();
    if (!rows.length) {
      setEmpty(interestList, "No kinks are configured yet.");
      return;
    }
    for (const interest of rows) {
      const row = makeElement("div", `connect-admin-interest-row${interest.is_active ? "" : " is-inactive"}`);
      row.append(makeElement("span", "", interest.name));
      row.append(makeButton(interest.is_active ? "Deactivate" : "Activate", async () => {
        await adminRequest(`/api/admin/connect/interests/${encodeURIComponent(interest.id)}`, {
          method: "PATCH",
          body: { is_active: !interest.is_active }
        });
        await loadConnectData();
      }));
      interestList.append(row);
    }
  }

  function renderMemberMedia(media) {
    const card = makeElement("article", "connect-admin-media");
    card.append(makeElement(
      "p",
      "",
      `${media.media_type === "photo" ? "Photo" : "Introduction video"} · ${media.moderation_status}`
    ));
    const preview = makeElement("div", "connect-admin-media-preview", "Private preview available for five minutes.");
    card.append(preview);
    card.append(makeButton("Preview", async () => {
      const result = await adminRequest(`/api/admin/connect/media/${encodeURIComponent(media.id)}`);
      const node = media.media_type === "photo" ? document.createElement("img") : document.createElement("video");
      node.src = result.signed_url;
      if (node instanceof HTMLVideoElement) {
        node.controls = true;
        node.playsInline = true;
        node.preload = "metadata";
      } else {
        node.alt = "Private member media for identity and consent review";
      }
      preview.replaceChildren(node);
    }));
    if (media.moderation_status !== "approved") {
      const certification = makeElement("label", "connect-admin-check connect-admin-media-certification");
      const confirmed = document.createElement("input");
      confirmed.type = "checkbox";
      certification.append(confirmed, makeElement(
        "span",
        "",
        "I reviewed the full media and confirmed it reveals no recognizable face, name, tattoos, distinctive marks, location clues, personal voice or identifying metadata."
      ));
      card.append(certification);
      const approve = makeButton("Approve as non-identifying", async () => {
        await adminRequest(`/api/admin/connect/media/${encodeURIComponent(media.id)}`, {
          method: "PATCH",
          body: { moderation_status: "approved", identity_safe_confirmed: true }
        });
        await loadConnectData();
      });
      approve.disabled = true;
      confirmed.addEventListener("change", () => {
        approve.disabled = !confirmed.checked;
      });
      card.append(approve);
    }
    if (media.moderation_status !== "rejected") {
      card.append(makeButton("Reject", async () => {
        await adminRequest(`/api/admin/connect/media/${encodeURIComponent(media.id)}`, {
          method: "PATCH",
          body: { moderation_status: "rejected" }
        });
        await loadConnectData();
      }));
    }
    return card;
  }

  function renderMembers(members) {
    memberList.replaceChildren();
    if (!members.length) {
      setEmpty(memberList, "No lady accounts have registered yet.");
      return;
    }
    for (const member of members) {
      const card = makeElement("article", "connect-admin-card");
      const profile = member.profile || {};
      const heading = makeElement("div", "admin-list-heading");
      heading.append(makeElement("h3", "", profile.display_name || "New lady account"));
      heading.append(makeElement("span", "connect-admin-member-state", member.status));
      card.append(heading);
      card.append(makeElement(
        "p",
        "",
        `Date of birth (admin review only): ${member.date_of_birth} · Adult confirmed: ${member.age_verified ? "Yes" : "No"} · Profile consent: ${profile.consent_confirmed ? "Confirmed" : "Not confirmed"}`
      ));
      card.append(makeElement(
        "p",
        "",
        `Profile review: ${profile.moderation_status || "not submitted"} · Visibility requested: ${profile.is_visible ? "Yes" : "No"}`
      ));
      if (profile.biography) card.append(makeElement("p", "", profile.biography));
      if (member.interests && member.interests.length) {
        card.append(makeElement("p", "", `Selected kinks: ${member.interests.join(", ")}`));
      }
      const actions = makeElement("div", "connect-admin-community-actions");
      if (member.status !== "approved") {
        actions.append(makeButton("Approve adult account", async () => {
          await adminRequest(`/api/admin/connect/members/${encodeURIComponent(member.user_id)}`, {
            method: "PATCH",
            body: { status: "approved", age_verified: true }
          });
          await loadConnectData();
        }));
      }
      if (member.status === "approved" && profile.consent_confirmed
        && profile.moderation_status !== "approved") {
        actions.append(makeButton("Approve profile (keep hidden)", async () => {
          await adminRequest(`/api/admin/connect/profiles/${encodeURIComponent(member.user_id)}`, {
            method: "PATCH",
            body: {
              moderation_status: "approved",
              consent_confirmed: true,
              is_visible: false,
              is_featured: false
            }
          });
          await loadConnectData();
        }));
        if (profile.is_visible) {
          actions.append(makeButton("Approve and make visible", async () => {
            await adminRequest(`/api/admin/connect/profiles/${encodeURIComponent(member.user_id)}`, {
              method: "PATCH",
              body: {
                moderation_status: "approved",
                consent_confirmed: true,
                is_visible: true,
                is_featured: false
              }
            });
            await loadConnectData();
          }, "button button-gold"));
        }
      }
      if (member.status !== "rejected") {
        actions.append(makeButton("Reject account", async () => {
          await adminRequest(`/api/admin/connect/members/${encodeURIComponent(member.user_id)}`, {
            method: "PATCH",
            body: { status: "rejected", age_verified: false }
          });
          await loadConnectData();
        }));
      }
      card.append(actions);
      const mediaGrid = makeElement("div", "connect-admin-media-list");
      if (member.media && member.media.length) {
        for (const media of member.media) mediaGrid.append(renderMemberMedia(media));
      } else {
        setEmpty(mediaGrid, "No member media uploaded.");
      }
      card.append(mediaGrid);
      memberList.append(card);
    }
  }

  function renderCommunityQueue(community) {
    pendingPostList.replaceChildren();
    for (const post of community.posts || []) {
      const card = makeElement("article", "connect-admin-card");
      card.append(makeElement("h3", "", post.topic));
      card.append(makeElement("p", "", `By ${post.author_alias} · ${new Date(post.created_at).toLocaleString()}`));
      card.append(makeElement("p", "", post.body));
      const actions = makeElement("div", "connect-admin-community-actions");
      for (const status of ["approved", "rejected"]) {
        actions.append(makeButton(status === "approved" ? "Publish topic" : "Reject topic", async () => {
          await adminRequest(`/api/admin/connect/community/posts/${encodeURIComponent(post.id)}`, {
            method: "PATCH",
            body: { moderation_status: status }
          });
          await loadConnectData();
        }, status === "approved" ? "button button-gold" : "button button-outline"));
      }
      card.append(actions);
      pendingPostList.append(card);
    }
    if (!pendingPostList.childElementCount) setEmpty(pendingPostList, "No topics are waiting for review.");

    pendingCommentList.replaceChildren();
    for (const comment of community.comments || []) {
      const card = makeElement("article", "connect-admin-card");
      card.append(makeElement("p", "", `Comment by ${comment.author_alias} · ${new Date(comment.created_at).toLocaleString()}`));
      card.append(makeElement("p", "", comment.body));
      const actions = makeElement("div", "connect-admin-community-actions");
      for (const status of ["approved", "rejected"]) {
        actions.append(makeButton(status === "approved" ? "Approve comment" : "Reject comment", async () => {
          await adminRequest(`/api/admin/connect/community/comments/${encodeURIComponent(comment.id)}`, {
            method: "PATCH",
            body: { moderation_status: status }
          });
          await loadConnectData();
        }, status === "approved" ? "button button-gold" : "button button-outline"));
      }
      card.append(actions);
      pendingCommentList.append(card);
    }
    if (!pendingCommentList.childElementCount) setEmpty(pendingCommentList, "No comments are waiting for review.");

    openReportList.replaceChildren();
    for (const report of community.reports || []) {
      const card = makeElement("article", "connect-admin-card");
      card.append(makeElement("p", "", `Report: ${report.reason} · ${new Date(report.created_at).toLocaleString()}`));
      card.append(makeElement("p", "", `Reported member ID: ${report.reported_id}`));
      if (report.details) card.append(makeElement("p", "", report.details));
      const actions = makeElement("div", "connect-admin-community-actions");
      for (const status of ["resolved", "dismissed"]) {
        actions.append(makeButton(status === "resolved" ? "Resolve report" : "Dismiss report", async () => {
          await adminRequest(`/api/admin/connect/reports/${encodeURIComponent(report.id)}`, {
            method: "PATCH",
            body: { status }
          });
          await loadConnectData();
        }));
      }
      card.append(actions);
      openReportList.append(card);
    }
    if (!openReportList.childElementCount) setEmpty(openReportList, "No open member reports.");
  }

  interestForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(interestForm);
    adminRequest("/api/admin/connect/interests", {
      method: "POST",
      body: { name: String(formData.get("name") || "").trim() }
    }).then(() => {
      interestForm.reset();
      return loadConnectData();
    }).catch((error) => showNotice(`Could not add kink: ${error.message}`, "error"));
  });

  refreshButton.addEventListener("click", loadConnectData);
  document.querySelector("#connect-admin-refresh-members").addEventListener("click", loadConnectData);
  document.querySelector("#connect-admin-refresh-community").addEventListener("click", loadConnectData);
  document.querySelector('[data-admin-tab="ladies"]').addEventListener("click", () => {
    if (!connectLoaded) loadConnectData();
  });
})();
