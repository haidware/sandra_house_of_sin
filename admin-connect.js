(() => {
  const listingList = document.querySelector("#connect-admin-listings");
  const interestList = document.querySelector("#connect-admin-interests");
  const createInterestList = document.querySelector("#connect-admin-create-interests");
  const interestForm = document.querySelector("#connect-admin-interest-form");
  const createForm = document.querySelector("#connect-admin-create-form");
  const whatsappForm = document.querySelector("#connect-admin-whatsapp-form");
  const refreshButton = document.querySelector("#connect-admin-refresh");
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
      const [listings, interestRows, settings] = await Promise.all([
        adminRequest("/api/admin/connect/listings"),
        adminRequest("/api/admin/connect/interests"),
        adminRequest("/api/admin/connect/settings")
      ]);
      interests = interestRows || [];
      whatsappForm.elements.admin_whatsapp_number.value = settings.admin_whatsapp_number || "";
      renderInterests(interests);
      renderInterestOptions(createInterestList);
      renderListings(listings || []);
      connectLoaded = true;
      showNotice("Ladies Connect profiles loaded.", "success");
    } catch (error) {
      showNotice(`Could not load Ladies Connect profiles: ${error.message}`, "error");
    }
  }

  function renderInterestOptions(container, selectedIds = []) {
    const selected = new Set(selectedIds);
    container.replaceChildren();
    const active = interests.filter((interest) => interest.is_active);
    if (!active.length) {
      setEmpty(container, "Add an active kink to make it available for profiles.");
      return;
    }
    for (const interest of active) {
      const label = makeElement("label", "connect-admin-interest-option");
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "interest_id";
      checkbox.value = interest.id;
      checkbox.checked = selected.has(interest.id);
      label.append(checkbox, makeElement("span", "", interest.name));
      container.append(label);
    }
  }

  function selectedInterestIds(container) {
    return [...container.querySelectorAll('input[name="interest_id"]:checked')].map((input) => input.value);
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

  function profilePayload(form, options = {}) {
    return {
      display_name: String(form.elements.display_name.value || "").trim(),
      age: Number(form.elements.age.value),
      biography: String(form.elements.biography.value || "").trim(),
      adult_verified: form.elements.adult_verified.checked,
      consent_confirmed: form.elements.consent_confirmed.checked,
      is_published: options.is_published === undefined ? false : options.is_published,
      is_featured: options.is_featured === undefined ? false : options.is_featured,
      interest_ids: selectedInterestIds(form)
    };
  }

  function renderMedia(media) {
    const card = makeElement("article", "connect-admin-media");
    card.append(makeElement(
      "p",
      "",
      `${media.media_type === "photo" ? "Photo" : "Introduction video"} · ${media.moderation_status}`
    ));
    const preview = makeElement("div", "connect-admin-media-preview", "Private preview available for five minutes.");
    card.append(preview);
    card.append(makeButton("Preview", async () => {
      const result = await adminRequest(`/api/admin/connect/listing-media/${encodeURIComponent(media.id)}`);
      const node = media.media_type === "photo" ? document.createElement("img") : document.createElement("video");
      node.src = result.signed_url;
      if (node instanceof HTMLVideoElement) {
        node.controls = true;
        node.playsInline = true;
        node.preload = "metadata";
      } else {
        node.alt = "Private profile media for admin review";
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
        await adminRequest(`/api/admin/connect/listing-media/${encodeURIComponent(media.id)}`, {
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
        await adminRequest(`/api/admin/connect/listing-media/${encodeURIComponent(media.id)}`, {
          method: "PATCH",
          body: { moderation_status: "rejected" }
        });
        await loadConnectData();
      }));
    }
    card.append(makeButton("Delete", async () => {
      await adminRequest(`/api/admin/connect/listing-media/${encodeURIComponent(media.id)}`, { method: "DELETE" });
      await loadConnectData();
    }));
    return card;
  }

  async function uploadMedia(listingId, file, mediaType) {
    const acceptedTypes = mediaType === "photo"
      ? ["image/jpeg", "image/png", "image/webp"]
      : ["video/mp4", "video/webm"];
    const maximumBytes = mediaType === "photo" ? 10 * 1024 * 1024 : 50 * 1024 * 1024;
    if (!acceptedTypes.includes(file.type) || !file.size || file.size > maximumBytes) {
      throw new Error(mediaType === "photo"
        ? "Choose a JPG, PNG or WebP photo no larger than 10 MB."
        : "Choose an MP4 or WebM video no larger than 50 MB.");
    }
    let uploadFile = file;
    if (mediaType === "photo") {
      const bitmap = await createImageBitmap(file);
      try {
        const scale = Math.min(1, 2048 / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (!context) throw new Error("The photo could not be prepared privately.");
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        uploadFile = await new Promise((resolve, reject) => {
          canvas.toBlob((blob) => {
            if (blob) resolve(blob);
            else reject(new Error("The photo metadata could not be removed."));
          }, "image/webp", 0.9);
        });
      } finally {
        bitmap.close();
      }
      if (uploadFile.size > maximumBytes) {
        throw new Error("The privacy-processed photo is larger than 10 MB.");
      }
    }
    await adminRequest(`/api/admin/connect/listings/${encodeURIComponent(listingId)}/media?type=${mediaType}`, {
      method: "POST",
      headers: { "Content-Type": uploadFile.type },
      body: uploadFile
    });
  }

  function renderListing(listing) {
    const card = makeElement("article", "connect-admin-card");
    const header = makeElement("div", "admin-list-heading");
    header.append(makeElement("h3", "", listing.display_name));
    const state = makeElement(
      "span",
      `connect-admin-member-state${listing.is_published ? "" : " is-draft"}`,
      listing.is_published ? "Published" : "Draft"
    );
    header.append(state);
    card.append(header);
    card.append(makeElement(
      "p",
      "connect-admin-verification-status",
      `Age ${listing.age} · Adult verified: ${listing.adult_verified ? "Yes" : "No"} · Consent recorded: ${listing.consent_confirmed ? "Yes" : "No"}`
    ));

    const edit = makeElement("form", "connect-admin-profile-form connect-admin-edit-form");
    const nameLabel = makeElement("label");
    nameLabel.append(makeElement("span", "", "Public alias (never her real name)"));
    const displayName = document.createElement("input");
    displayName.name = "display_name";
    displayName.maxLength = 80;
    displayName.required = true;
    displayName.value = listing.display_name;
    nameLabel.append(displayName);
    const ageLabel = makeElement("label");
    ageLabel.append(makeElement("span", "", "Age"));
    const age = document.createElement("input");
    age.name = "age";
    age.type = "number";
    age.min = "18";
    age.max = "120";
    age.step = "1";
    age.required = true;
    age.value = listing.age;
    ageLabel.append(age);
    ageLabel.querySelector("span").textContent = "Admin-only age verification";
    const biographyLabel = makeElement("label", "connect-admin-wide");
    biographyLabel.append(makeElement("span", "", "Her adventure story · what should a guest expect?"));
    const biography = document.createElement("textarea");
    biography.name = "biography";
    biography.maxLength = 1000;
    biography.rows = 4;
    biography.value = listing.biography || "";
    biography.placeholder = "Use an alias only. Do not include real names, exact locations, contact details or identifying clues.";
    biographyLabel.append(biography);
    edit.append(nameLabel, ageLabel, biographyLabel);

    const interestField = makeElement("fieldset", "connect-admin-fieldset connect-admin-wide");
    interestField.append(makeElement("legend", "", "Kinks"));
    const interestOptions = makeElement("div", "connect-admin-interest-options");
    renderInterestOptions(interestOptions, listing.interest_ids || []);
    interestField.append(interestOptions);
    edit.append(interestField);

    for (const [field, labelText] of [
      ["adult_verified", "I verified that she is at least 18 years old."],
      ["consent_confirmed", "She consented to this profile and its approved media being published."],
      ["is_published", "Publish this profile after its photo is approved."],
      ["is_featured", "Feature this profile"]
    ]) {
      const label = makeElement("label", "connect-admin-check connect-admin-wide");
      const checkbox = document.createElement("input");
      checkbox.name = field;
      checkbox.type = "checkbox";
      checkbox.checked = Boolean(listing[field]);
      label.append(checkbox, makeElement("span", "", labelText));
      edit.append(label);
    }
    const publishedInput = edit.elements.is_published;
    const featuredInput = edit.elements.is_featured;
    const verifiedInput = edit.elements.adult_verified;
    const consentInput = edit.elements.consent_confirmed;
    const updatePublishControls = () => {
      const ready = verifiedInput.checked && consentInput.checked;
      publishedInput.disabled = !ready;
      featuredInput.disabled = !publishedInput.checked;
      if (!publishedInput.checked) featuredInput.checked = false;
      if (!ready) publishedInput.checked = false;
    };
    verifiedInput.addEventListener("change", updatePublishControls);
    consentInput.addEventListener("change", updatePublishControls);
    publishedInput.addEventListener("change", updatePublishControls);
    updatePublishControls();

    const save = makeElement("button", "button button-gold connect-admin-wide", "Save profile");
    save.type = "submit";
    edit.append(save);
    edit.addEventListener("submit", (event) => {
      event.preventDefault();
      const payload = profilePayload(edit, {
        is_published: publishedInput.checked,
        is_featured: featuredInput.checked
      });
      adminRequest(`/api/admin/connect/listings/${encodeURIComponent(listing.id)}`, {
        method: "PATCH",
        body: payload
      }).then(loadConnectData).catch((error) => {
        showNotice(`Could not save profile: ${error.message}`, "error");
      });
    });
    card.append(edit);

    const mediaSection = makeElement("section", "connect-admin-listing-media");
    mediaSection.append(makeElement("h4", "", "Photos & introduction video"));
    mediaSection.append(makeElement(
      "p",
      "",
      "Upload up to five photos and one video. Photos are re-encoded to remove image metadata. Only publish media after checking that no face, voice, distinctive mark, background or other clue identifies her."
    ));
    const uploadForm = makeElement("div", "connect-admin-upload-grid");
    const photoLabel = makeElement("label");
    photoLabel.append(makeElement("span", "", "Photos (JPEG, PNG or WebP · 10 MB max each)"));
    const photos = document.createElement("input");
    photos.type = "file";
    photos.accept = "image/jpeg,image/png,image/webp";
    photos.multiple = true;
    photoLabel.append(photos);
    const uploadPhotos = makeButton("Upload photos", async () => {
      if (!photos.files.length) throw new Error("Choose at least one photo.");
      for (const file of photos.files) await uploadMedia(listing.id, file, "photo");
      await loadConnectData();
    }, "button button-outline");
    const videoLabel = makeElement("label");
    videoLabel.append(makeElement("span", "", "Non-identifying video (MP4 or WebM · 50 MB max; remove audio and metadata before upload)"));
    const video = document.createElement("input");
    video.type = "file";
    video.accept = "video/mp4,video/webm";
    videoLabel.append(video);
    const uploadVideo = makeButton("Upload video", async () => {
      if (!video.files.length) throw new Error("Choose an introduction video.");
      await uploadMedia(listing.id, video.files[0], "intro_video");
      await loadConnectData();
    }, "button button-outline");
    uploadForm.append(photoLabel, uploadPhotos, videoLabel, uploadVideo);
    mediaSection.append(uploadForm);
    const mediaGrid = makeElement("div", "connect-admin-media-list");
    if (listing.media && listing.media.length) {
      for (const media of listing.media) mediaGrid.append(renderMedia(media));
    } else {
      setEmpty(mediaGrid, "No media has been uploaded.");
    }
    mediaSection.append(mediaGrid);
    card.append(mediaSection);

    card.append(makeButton("Delete profile", async () => {
      if (!window.confirm(`Permanently delete ${listing.display_name}'s profile and its uploaded media?`)) return;
      await adminRequest(`/api/admin/connect/listings/${encodeURIComponent(listing.id)}`, { method: "DELETE" });
      await loadConnectData();
    }));
    return card;
  }

  function renderListings(listings) {
    listingList.replaceChildren();
    if (!listings.length) {
      setEmpty(listingList, "No profiles yet. Create an anonymous profile for a lady above.");
      return;
    }
    for (const listing of listings) listingList.append(renderListing(listing));
  }

  whatsappForm.addEventListener("submit", (event) => {
    event.preventDefault();
    adminRequest("/api/admin/connect/settings", {
      method: "PATCH",
      body: {
        admin_whatsapp_number: String(whatsappForm.elements.admin_whatsapp_number.value || "").trim()
      }
    }).then(loadConnectData).catch((error) => {
      showNotice(`Could not save the admin WhatsApp number: ${error.message}`, "error");
    });
  });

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

  createForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const payload = profilePayload(createForm);
    adminRequest("/api/admin/connect/listings", {
      method: "POST",
      body: payload
    }).then(() => {
      createForm.reset();
      return loadConnectData();
    }).catch((error) => showNotice(`Could not create profile: ${error.message}`, "error"));
  });

  refreshButton.addEventListener("click", loadConnectData);
  document.querySelector('[data-admin-tab="ladies"]').addEventListener("click", () => {
    if (!connectLoaded) loadConnectData();
  });
})();
