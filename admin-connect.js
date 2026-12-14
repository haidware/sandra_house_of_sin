(() => {
  const interestList = document.querySelector("#connect-admin-interests");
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

  async function loadConnectData() {
    showNotice("Loading Ladies Connect settings…");
    try {
      const [interests, settings] = await Promise.all([
        adminRequest("/api/admin/connect/interests"),
        adminRequest("/api/admin/connect/settings")
      ]);
      renderInterests(interests || []);
      settingsForm.elements.admin_whatsapp_number.value = settings.admin_whatsapp_number || "";
      connectLoaded = true;
      showNotice("Ladies Connect settings loaded.", "success");
    } catch (error) {
      showNotice(`Could not load Ladies Connect settings: ${error.message}`, "error");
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
