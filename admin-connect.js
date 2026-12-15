(() => {
  const interestList = document.querySelector("#connect-admin-interests");
  const memberList = document.querySelector("#connect-admin-members");
  const interestForm = document.querySelector("#connect-admin-interest-form");
  const settingsForm = document.querySelector("#connect-admin-settings-form");
  const refreshButton = document.querySelector("#connect-admin-refresh");
  const generateCodeButton = document.querySelector("#connect-admin-generate-code");
  const codeResult = document.querySelector("#connect-admin-code-result");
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

  function renderInterests(rows) {
    interestList.replaceChildren();
    if (!rows.length) {
      interestList.append(makeElement("p", "connect-admin-empty", "No kinks are configured yet."));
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

  function renderMembers(rows) {
    memberList.replaceChildren();
    if (!rows.length) {
      memberList.append(makeElement("p", "connect-admin-empty", "No sister profiles have been created yet."));
      return;
    }

    for (const member of rows) {
      const profile = member.profile || {};
      const card = makeElement("article", "connect-admin-member-card");
      const details = makeElement("div", "connect-admin-member-details");
      details.append(makeElement("h3", "", profile.display_name || "Unnamed profile"));
      details.append(makeElement("p", "", [
        `Account: ${member.status}`,
        `Profile: ${profile.is_visible ? "Visible" : "Hidden"}`,
        `Moderation: ${profile.moderation_status || "Unavailable"}`
      ].join(" · ")));

      const actions = makeElement("div", "connect-admin-member-actions");
      if (member.profile) {
        actions.append(makeButton(profile.is_visible ? "Hide profile" : "Show profile", async () => {
          await adminRequest(`/api/admin/connect/profiles/${encodeURIComponent(member.user_id)}/visibility`, {
            method: "PATCH",
            body: { is_visible: !profile.is_visible }
          });
          await loadConnectData();
        }));
      }
      actions.append(makeButton("Delete account & profile", async () => {
        if (!window.confirm(`Permanently delete ${profile.display_name || "this sister"}'s account, profile, community posts and uploaded media? This cannot be undone.`)) {
          return;
        }
        const result = await adminRequest(`/api/admin/connect/profiles/${encodeURIComponent(member.user_id)}`, {
          method: "DELETE"
        });
        await loadConnectData();
        if (result.cleanupError) {
          showNotice(`Account and profile deleted, but uploaded media cleanup failed: ${result.cleanupError}`, "error");
        }
      }, "button button-outline connect-admin-delete"));
      card.append(details, actions);
      memberList.append(card);
    }
  }

  async function loadConnectData() {
    showNotice("Loading Ladies Connect settings and sister profiles…");
    try {
      const [interests, settings, members] = await Promise.all([
        adminRequest("/api/admin/connect/interests"),
        adminRequest("/api/admin/connect/settings"),
        adminRequest("/api/admin/connect/members")
      ]);
      renderInterests(interests || []);
      renderMembers(members || []);
      settingsForm.elements.admin_whatsapp_number.value = settings.admin_whatsapp_number || "";
      connectLoaded = true;
      showNotice("Ladies Connect settings and sister profiles loaded.", "success");
    } catch (error) {
      showNotice(`Could not load Ladies Connect data: ${error.message}`, "error");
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
    }).catch((error) => showNotice(`Could not add kink: ${error.message}`, "error"));
  });

  settingsForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = settingsForm.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      const result = await adminRequest("/api/admin/connect/settings", {
        method: "PATCH",
        body: {
          admin_whatsapp_number: String(settingsForm.elements.admin_whatsapp_number.value || "").trim()
        }
      });
      settingsForm.elements.admin_whatsapp_number.value = result.admin_whatsapp_number || "";
      showNotice("Paid introduction contact settings saved.", "success");
    } catch (error) {
      showNotice(`Could not save contact settings: ${error.message}`, "error");
    } finally {
      button.disabled = false;
    }
  });

  generateCodeButton.addEventListener("click", async () => {
    generateCodeButton.disabled = true;
    codeResult.replaceChildren();
    try {
      const result = await adminRequest("/api/admin/connect/signup-codes", {
        method: "POST",
        body: {}
      });
      const label = makeElement("p", "", "Copy this one-time code and share it privately. It will not be shown again.");
      const code = document.createElement("code");
      code.textContent = result.code;
      const copy = makeButton("Copy code", async () => {
        await navigator.clipboard.writeText(result.code);
        copy.textContent = "Copied";
      });
      codeResult.append(label, code, copy);
    } catch (error) {
      showNotice(`Could not generate signup code: ${error.message}`, "error");
    } finally {
      generateCodeButton.disabled = false;
    }
  });

  refreshButton.addEventListener("click", loadConnectData);
  document.querySelector('[data-admin-tab="ladies"]').addEventListener("click", () => {
    if (!connectLoaded) loadConnectData();
  });
})();
