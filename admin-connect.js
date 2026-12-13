(() => {
  const memberList = document.querySelector("#connect-admin-members");
  const interestList = document.querySelector("#connect-admin-interests");
  const reportList = document.querySelector("#connect-admin-reports");
  const interestForm = document.querySelector("#connect-admin-interest-form");
  const refreshButton = document.querySelector("#connect-admin-refresh");
  const namesById = new Map();
  let connectLoaded = false;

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
    const message = makeElement("p", "connect-admin-empty", text);
    container.replaceChildren(message);
  }

  async function loadConnectData() {
    showNotice("Loading Ladies Connect moderation data…");
    try {
      const [members, interests, reports] = await Promise.all([
        adminRequest("/api/admin/connect/members"),
        adminRequest("/api/admin/connect/interests"),
        adminRequest("/api/admin/connect/reports")
      ]);
      namesById.clear();
      for (const member of members) {
        namesById.set(member.user_id, member.profile?.display_name || member.user_id);
      }
      renderMembers(members);
      renderInterests(interests);
      renderReports(reports);
      connectLoaded = true;
      showNotice("Ladies Connect moderation data loaded.", "success");
    } catch (error) {
      showNotice(`Could not load Ladies Connect moderation data: ${error.message}`, "error");
    }
  }

  function renderMembers(members) {
    memberList.replaceChildren();
    if (!members.length) {
      setEmpty(memberList, "No member applications have been submitted.");
      return;
    }
    for (const member of members) {
      const card = makeElement("article", "connect-admin-card");
      const profile = member.profile;
      const displayName = profile?.display_name || "Profile setup not started";
      namesById.set(member.user_id, displayName);
      const heading = makeElement("div", "admin-list-heading");
      heading.append(makeElement("h3", "", displayName));
      const state = makeElement("span", `connect-admin-member-state${["rejected", "suspended"].includes(member.status) ? ` is-${member.status}` : ""}`, member.status);
      heading.append(state);
      card.append(heading);

      const age = calculateAge(member.date_of_birth);
      card.append(makeElement(
        "p",
        "",
        `${member.member_type === "lady" ? "Lady" : "Guest"} · Date of birth: ${member.date_of_birth} · Submitted age: ${age || "unavailable"} · Adult verified: ${member.age_verified ? "Yes" : "No"}`
      ));
      if (profile) {
        card.append(makeElement("p", "", `${profile.location || "No location"} · Profile review: ${profile.moderation_status} · ${profile.is_visible ? "Visible" : "Hidden"}${profile.is_featured ? " · Featured" : ""}`));
        if (profile.biography) card.append(makeElement("p", "", profile.biography));
      }
      if (member.interests.length) card.append(makeElement("p", "", `Selected interests: ${member.interests.join(", ")}`));

      if (member.member_type === "lady" && profile) {
        const featureForm = makeElement("form", "connect-admin-feature-form");
        const approvedLabel = makeElement("label");
        const approved = document.createElement("input");
        approved.type = "checkbox";
        approved.checked = profile.moderation_status === "approved";
        approvedLabel.append(approved, makeElement("span", "", "Profile text reviewed and approved"));
        const canPublish = () => member.status === "approved" && member.age_verified && age >= 18 && approved.checked;
        const visibleLabel = makeElement("label");
        const visible = document.createElement("input");
        visible.type = "checkbox";
        visible.checked = profile.is_visible;
        visible.disabled = !canPublish();
        visibleLabel.append(visible, makeElement("span", "", "Visible to approved members"));
        const featuredLabel = makeElement("label");
        const featured = document.createElement("input");
        featured.type = "checkbox";
        featured.checked = profile.is_featured;
        featured.disabled = !canPublish();
        featuredLabel.append(featured, makeElement("span", "", "Feature profile"));
        approved.addEventListener("change", () => {
          visible.disabled = !canPublish();
          featured.disabled = !canPublish();
          if (!approved.checked) {
            visible.checked = false;
            featured.checked = false;
          }
        });
        const saveProfile = makeElement("button", "", "Save profile settings");
        saveProfile.type = "submit";
        featureForm.append(approvedLabel, visibleLabel, featuredLabel, saveProfile);
        featureForm.addEventListener("submit", (event) => {
          event.preventDefault();
          adminRequest(`/api/admin/connect/profiles/${encodeURIComponent(member.user_id)}`, {
            method: "PATCH",
            body: {
              moderation_status: approved.checked ? "approved" : "rejected",
              is_visible: visible.checked,
              is_featured: featured.checked
            }
          }).then(loadConnectData).catch((error) => {
            showNotice(`Could not update profile settings: ${error.message}`, "error");
          });
        });
        card.append(featureForm);
      }

      if (member.media.length) {
        const details = document.createElement("details");
        const summary = makeElement("summary", "", `Review media (${member.media.length})`);
        details.append(summary);
        const mediaList = makeElement("div", "connect-admin-media-list");
        for (const media of member.media) mediaList.append(renderMedia(media));
        details.append(mediaList);
        card.append(details);
      } else {
        card.append(makeElement("p", "", "No profile media uploaded."));
      }

      const form = makeElement("form", "connect-admin-review-form");
      const verificationLabel = makeElement("label", "connect-admin-check");
      const verified = document.createElement("input");
      verified.type = "checkbox";
      verified.checked = Boolean(member.age_verified);
      verificationLabel.append(
        verified,
        makeElement("span", "", "I have verified this member is 18 or older using the approved review process. No ID document is stored here.")
      );
      const outcomeLabel = makeElement("label");
      outcomeLabel.append(makeElement("span", "", "Account review"));
      const outcome = document.createElement("select");
      for (const [value, label] of [
        ["approved", "Approve"],
        ["rejected", "Reject"],
        ["suspended", "Suspend"]
      ]) outcome.add(new Option(label, value));
      outcome.value = ["approved", "rejected", "suspended"].includes(member.status) ? member.status : "approved";
      outcomeLabel.append(outcome);
      const save = makeElement("button", "button button-gold", "Save review");
      save.type = "submit";
      form.append(verificationLabel, outcomeLabel, save);
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        if (outcome.value === "approved" && !verified.checked) {
          showNotice("Confirm adult verification before approving this account.", "error");
          return;
        }
        adminRequest(`/api/admin/connect/members/${encodeURIComponent(member.user_id)}`, {
          method: "PATCH",
          body: { status: outcome.value, age_verified: verified.checked }
        }).then(loadConnectData).catch((error) => {
          showNotice(`Could not review member: ${error.message}`, "error");
        });
      });
      card.append(form);
      memberList.append(card);
    }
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

  function renderMedia(media) {
    const card = makeElement("article", "connect-admin-media");
    card.dataset.mediaId = media.id;
    card.append(makeElement("p", "", `${media.media_type === "photo" ? "Photo" : "Introduction video"} · ${media.moderation_status}`));
    const preview = makeElement("div", "connect-admin-media-preview", "Private preview available for five minutes.");
    card.append(preview);
    const actions = makeElement("div", "connect-admin-media-actions");
    actions.append(makeButton("Preview", async () => {
      const result = await adminRequest(`/api/admin/connect/media/${encodeURIComponent(media.id)}`);
      const node = media.media_type === "photo" ? document.createElement("img") : document.createElement("video");
      node.src = result.signed_url;
      if (node instanceof HTMLVideoElement) {
        node.controls = true;
        node.playsInline = true;
        node.preload = "metadata";
      } else {
        node.alt = "Private member media for admin review";
      }
      preview.replaceChildren(node);
    }));
    for (const [status, label] of [["approved", "Approve"], ["rejected", "Reject"]]) {
      if (media.moderation_status === status) continue;
      actions.append(makeButton(label, async () => {
        await adminRequest(`/api/admin/connect/media/${encodeURIComponent(media.id)}`, {
          method: "PATCH",
          body: { moderation_status: status }
        });
        await loadConnectData();
      }));
    }
    card.append(actions);
    return card;
  }

  function renderInterests(interests) {
    interestList.replaceChildren();
    if (!interests.length) {
      setEmpty(interestList, "No interests are configured yet.");
      return;
    }
    for (const interest of interests) {
      const row = makeElement("div", `connect-admin-interest-row${interest.is_active ? "" : " is-inactive"}`);
      row.append(makeElement("span", "", interest.name));
      row.append(makeButton(
        interest.is_active ? "Deactivate" : "Activate",
        async () => {
          await adminRequest(`/api/admin/connect/interests/${encodeURIComponent(interest.id)}`, {
            method: "PATCH",
            body: { is_active: !interest.is_active }
          });
          await loadConnectData();
        }
      ));
      interestList.append(row);
    }
  }

  function renderReports(reports) {
    reportList.replaceChildren();
    if (!reports.length) {
      setEmpty(reportList, "There are no open reports.");
      return;
    }
    for (const report of reports) {
      const card = makeElement("article", "connect-admin-card");
      card.append(makeElement("h3", "", `${report.reason.replaceAll("_", " ")} · ${namesById.get(report.reported_id) || "Member"}`));
      card.append(makeElement("p", "", `Reported by ${namesById.get(report.reporter_id) || report.reporter_id} · ${new Date(report.created_at).toLocaleString()}`));
      if (report.details) card.append(makeElement("p", "", report.details));
      const actions = makeElement("div", "connect-admin-report-actions");
      actions.append(makeButton("Mark resolved", async () => {
        await adminRequest(`/api/admin/connect/reports/${encodeURIComponent(report.id)}`, {
          method: "PATCH",
          body: { status: "resolved" }
        });
        await loadConnectData();
      }));
      actions.append(makeButton("Dismiss", async () => {
        await adminRequest(`/api/admin/connect/reports/${encodeURIComponent(report.id)}`, {
          method: "PATCH",
          body: { status: "dismissed" }
        });
        await loadConnectData();
      }));
      card.append(actions);
      reportList.append(card);
    }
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
    }).catch((error) => showNotice(`Could not add interest: ${error.message}`, "error"));
  });
  refreshButton.addEventListener("click", loadConnectData);
  document.querySelector('[data-admin-tab="ladies"]').addEventListener("click", () => {
    if (!connectLoaded) loadConnectData();
  });
})();
