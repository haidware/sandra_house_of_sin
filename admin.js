const adminNotice = document.querySelector("#admin-notice");
const setupPanel = document.querySelector("#admin-setup");
const loginForm = document.querySelector("#login-form");
const workspace = document.querySelector("#admin-workspace");
const signOutButton = document.querySelector("#sign-out");
const eventForm = document.querySelector("#event-form");
const packageList = document.querySelector("#package-editor-list");
const eventList = document.querySelector("#event-list");
const galleryList = document.querySelector("#gallery-list");
const galleryEventSelect = document.querySelector('#gallery-form select[name="event_id"]');
const eventPhotoInput = eventForm.elements.event_photos;
const eventPhotoCount = document.querySelector("#event-photo-count");
const eventPhotoHelp = document.querySelector("#event-photo-help");
const eventPhotoList = document.querySelector("#event-photo-list");
let eventsCache = [];
let galleryCache = [];
let currentEventImage = { url: "", path: "" };
let slugWasEdited = false;

function showNotice(message, type) {
  adminNotice.textContent = message;
  adminNotice.className = `admin-notice${type ? ` is-${type}` : ""}`;
}

async function adminRequest(url, options = {}) {
  const headers = new Headers(options.headers || {});
  if (options.body && !(options.body instanceof Blob)) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(options.body);
  }
  const response = await fetch(url, {
    ...options,
    headers,
    credentials: "same-origin"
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

function showAdminSetup(message) {
  setupPanel.hidden = false;
  loginForm.hidden = true;
  workspace.hidden = true;
  signOutButton.hidden = true;
  showNotice(message, "error");
}

function slugify(value) {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function addPackageRow(packageData) {
  const row = document.createElement("fieldset");
  row.className = "package-editor-row";

  const nameLabel = document.createElement("label");
  nameLabel.textContent = "Package name";
  const nameInput = document.createElement("input");
  nameInput.type = "text";
  nameInput.required = true;
  nameInput.maxLength = 100;
  nameInput.dataset.packageName = "";
  nameInput.value = packageData.name || "";
  nameLabel.append(nameInput);

  const priceLabel = document.createElement("label");
  priceLabel.textContent = "Price (NGN)";
  const priceInput = document.createElement("input");
  priceInput.type = "number";
  priceInput.min = "0";
  priceInput.step = "1";
  priceInput.required = true;
  priceInput.dataset.packagePrice = "";
  priceInput.value = packageData.price ?? "";
  priceLabel.append(priceInput);

  const descriptionLabel = document.createElement("label");
  descriptionLabel.className = "field-wide";
  descriptionLabel.textContent = "Package note";
  const descriptionInput = document.createElement("input");
  descriptionInput.type = "text";
  descriptionInput.maxLength = 180;
  descriptionInput.dataset.packageDescription = "";
  descriptionInput.value = packageData.description || "";
  descriptionLabel.append(descriptionInput);

  const inclusionsLabel = document.createElement("label");
  inclusionsLabel.className = "field-wide";
  inclusionsLabel.textContent = "What is included (one item per line)";
  const inclusionsInput = document.createElement("textarea");
  inclusionsInput.rows = 4;
  inclusionsInput.dataset.packageInclusions = "";
  inclusionsInput.value = Array.isArray(packageData.inclusions)
    ? packageData.inclusions.join("\n")
    : "";
  inclusionsLabel.append(inclusionsInput);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "admin-remove";
  removeButton.textContent = "Remove package";
  removeButton.addEventListener("click", () => row.remove());

  row.append(nameLabel, priceLabel, descriptionLabel, inclusionsLabel, removeButton);
  packageList.append(row);
}

function resetEventForm() {
  eventForm.reset();
  eventForm.elements.id.value = "";
  eventForm.elements.sort_order.value = String(eventsCache.length + 1);
  eventForm.elements.is_published.checked = true;
  eventForm.elements.is_featured.checked = eventsCache.length === 0;
  eventForm.elements.image.value = "";
  eventForm.elements.title.focus();
  currentEventImage = { url: "", path: "" };
  slugWasEdited = false;
  renderEventPhotos("");
  const preview = document.querySelector("#event-image-preview");
  preview.removeAttribute("src");
  preview.hidden = true;
  document.querySelector("#event-form-title").textContent = "Add an event";
  packageList.replaceChildren();
  addPackageRow({
    name: "Standard",
    price: 60000,
    description: "Event gate fee and hotel accommodation",
    inclusions: ["Event gate fee", "Hotel accommodation"]
  });
  addPackageRow({
    name: "Premium",
    price: 100000,
    description: "Premium event package",
    inclusions: ["Event gate fee", "Hotel accommodation"]
  });
}

function renderEventList() {
  eventList.replaceChildren();
  if (!eventsCache.length) {
    const empty = document.createElement("p");
    empty.className = "admin-empty";
    empty.textContent = "No events yet. Add your first event to get started.";
    eventList.append(empty);
    return;
  }

  eventsCache.forEach((event) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "admin-record";
    button.classList.toggle("is-selected", event.id === eventForm.elements.id.value);
    const title = document.createElement("strong");
    title.textContent = event.title;
    const status = document.createElement("span");
    status.textContent = event.is_published ? "Published" : "Hidden";
    button.append(title, status);
    button.addEventListener("click", async () => {
      try {
        await selectEvent(event.id);
      } catch (error) {
        showNotice(`Could not load event: ${error.message}`, "error");
      }
    });
    eventList.append(button);
  });
}

async function loadEvents() {
  eventsCache = await adminRequest("/api/admin/events");
  renderEventList();
  galleryEventSelect.replaceChildren(new Option("General gallery", ""));
  eventsCache.forEach((event) => galleryEventSelect.add(new Option(event.title, event.id)));
}

function renderEventPhotos(eventId) {
  const photos = galleryCache.filter((image) => image.event_id === eventId);
  const selectedCount = eventPhotoInput.files.length;
  eventPhotoCount.textContent = `${photos.length} / 5 photos saved${selectedCount ? ` · ${selectedCount} selected` : ""}`;
  eventPhotoCount.classList.toggle("is-over-limit", photos.length + selectedCount > 5);
  eventPhotoHelp.textContent = eventId
    ? "Choose up to five photos. Selected photos upload when you save the event. Remove a photo here or manage its visibility in Gallery."
    : "Choose photos for a new event. They upload after you save the event and create its slideshow.";
  eventPhotoList.replaceChildren();

  if (!eventId || !photos.length) {
    const empty = document.createElement("p");
    empty.className = "admin-empty";
    empty.textContent = eventId ? "No event photos yet." : "Save the event to manage its slideshow.";
    eventPhotoList.append(empty);
    return;
  }

  photos.forEach((image, index) => {
    const card = document.createElement("article");
    card.className = "admin-event-photo";
    const photo = document.createElement("img");
    photo.src = image.image_url;
    photo.alt = image.alt_text || image.caption;
    photo.loading = "lazy";
    const details = document.createElement("div");
    details.className = "admin-gallery-details";
    const caption = document.createElement("strong");
    caption.textContent = image.caption;
    const state = document.createElement("span");
    state.textContent = `${index + 1} · ${image.is_published ? "Shown on slideshow" : "Hidden from slideshow"}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "admin-remove";
    remove.textContent = "Remove photo";
    remove.addEventListener("click", () => deleteGalleryImage(image));
    details.append(caption, state, remove);
    card.append(photo, details);
    eventPhotoList.append(card);
  });
}

async function selectEvent(eventId) {
  showNotice("", "");
  const { event, packages } = await adminRequest(`/api/admin/events/${encodeURIComponent(eventId)}`);
  eventForm.elements.id.value = event.id;
  eventForm.elements.title.value = event.title;
  eventForm.elements.slug.value = event.slug;
  eventForm.elements.tagline.value = event.tagline || "";
  eventForm.elements.event_date.value = event.event_date || "";
  eventForm.elements.summary.value = event.summary || "";
  eventForm.elements.write_up.value = event.write_up || "";
  eventForm.elements.hotel_name.value = event.hotel_name || "";
  eventForm.elements.location.value = event.location || "";
  eventForm.elements.hotel_booking_url.value = event.hotel_booking_url || "";
  eventForm.elements.sort_order.value = String(event.sort_order || 0);
  eventForm.elements.is_featured.checked = event.is_featured;
  eventForm.elements.is_published.checked = event.is_published;
  eventForm.elements.image.value = "";
  eventPhotoInput.value = "";
  currentEventImage = { url: event.image_url || "", path: event.image_path || "" };
  slugWasEdited = true;

  const preview = document.querySelector("#event-image-preview");
  if (currentEventImage.url) {
    preview.src = currentEventImage.url;
    preview.alt = `${event.title} event image preview`;
    preview.hidden = false;
  } else {
    preview.removeAttribute("src");
    preview.hidden = true;
  }

  document.querySelector("#event-form-title").textContent = `Edit: ${event.title}`;
  packageList.replaceChildren();
  (packages || []).forEach((item) => addPackageRow(item));
  renderEventPhotos(event.id);
  renderEventList();
}

function validateImageFile(file) {
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    throw new Error("Choose a JPEG, PNG, WebP or GIF image.");
  }
  if (file.size > 8 * 1024 * 1024) throw new Error("Images must be 8 MB or smaller.");
}

async function uploadImage(file, folder) {
  if (!file || !file.name || !file.size) return null;
  validateImageFile(file);

  return adminRequest(`/api/admin/upload?folder=${encodeURIComponent(folder)}`, {
    method: "POST",
    headers: { "Content-Type": file.type },
    body: file
  });
}

async function uploadEventPhotos(event, files) {
  const currentPhotos = galleryCache.filter((image) => image.event_id === event.id);
  let sortOrder = Math.max(0, ...currentPhotos.map((image) => Number(image.sort_order) || 0)) + 1;

  for (let index = 0; index < files.length; index += 1) {
    const file = files[index];
    try {
      const image = await uploadImage(file, "gallery");
      const caption = file.name.replace(/\.[^.]+$/, "").slice(0, 160) || `${event.title} photo`;
      await adminRequest("/api/admin/gallery", {
        method: "POST",
        body: {
          caption,
          alt_text: `${event.title}: ${caption}`.slice(0, 240),
          event_id: event.id,
          sort_order: sortOrder,
          is_published: true,
          image_url: image.image_url,
          image_path: image.image_path
        }
      });
      sortOrder += 1;
    } catch (error) {
      throw new Error(`Uploaded ${index} of ${files.length} selected photos. ${error.message}`);
    }
  }
}

function readPackages() {
  return Array.from(packageList.querySelectorAll(".package-editor-row")).map((row, index) => {
    const name = row.querySelector("[data-package-name]").value.trim();
    const price = Number(row.querySelector("[data-package-price]").value);
    const description = row.querySelector("[data-package-description]").value.trim();
    const inclusions = row.querySelector("[data-package-inclusions]").value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    return { name, slug: slugify(name), price, description, inclusions, sort_order: index + 1 };
  });
}

async function saveEvent(event) {
  event.preventDefault();
  showNotice("Saving event and packages…");
  const formData = new FormData(eventForm);
  const title = String(formData.get("title") || "").trim();
  const slug = slugify(String(formData.get("slug") || ""));
  const packages = readPackages();
  const eventPhotoFiles = Array.from(eventPhotoInput.files);
  const eventId = String(formData.get("id") || "");
  const currentPhotoCount = galleryCache.filter((image) => image.event_id === eventId).length;
  if (!title || !slug) {
    showNotice("Enter an event name and a valid page slug.", "error");
    return;
  }
  if (packages.some((item) =>
    !item.name || !item.slug || !Number.isSafeInteger(item.price) || item.price < 0
  )) {
    showNotice("Give each package a name and a whole-number price.", "error");
    return;
  }
  if (new Set(packages.map((item) => item.slug)).size !== packages.length) {
    showNotice("Package names must be unique within an event.", "error");
    return;
  }
  if (eventPhotoFiles.length && currentPhotoCount + eventPhotoFiles.length > 5) {
    showNotice(currentPhotoCount >= 5
      ? `This event already has ${currentPhotoCount} saved photos. Remove photos before adding more.`
      : `This event has ${currentPhotoCount} saved photos. Select no more than ${5 - currentPhotoCount} additional photos.`,
    "error");
    return;
  }
  try {
    eventPhotoFiles.forEach(validateImageFile);
  } catch (error) {
    showNotice(`Could not upload event photos: ${error.message}`, "error");
    return;
  }

  const image = await uploadImage(formData.get("image"), "events");
  const payload = {
    id: String(formData.get("id") || "") || null,
    event: {
      title,
      slug,
      tagline: String(formData.get("tagline") || "").trim(),
      event_date: String(formData.get("event_date") || "") || null,
      summary: String(formData.get("summary") || "").trim(),
      write_up: String(formData.get("write_up") || "").trim(),
      hotel_name: String(formData.get("hotel_name") || "").trim(),
      location: String(formData.get("location") || "").trim(),
      hotel_booking_url: String(formData.get("hotel_booking_url") || "").trim(),
      image_url: image ? image.image_url : currentEventImage.url,
      image_path: image ? image.image_path : currentEventImage.path,
      is_featured: formData.get("is_featured") === "on",
      is_published: formData.get("is_published") === "on",
      sort_order: Number(formData.get("sort_order")) || 0
    },
    packages
  };
  const { event: savedEvent } = await adminRequest("/api/admin/events", {
    method: "POST",
    body: payload
  });

  let photoUploadError = null;
  try {
    await uploadEventPhotos(savedEvent, eventPhotoFiles);
  } catch (error) {
    photoUploadError = error;
  }

  await loadEvents();
  await loadGallery();
  await selectEvent(savedEvent.id);
  if (photoUploadError) {
    showNotice(`Event and packages saved, but some slideshow photos were not saved: ${photoUploadError.message}`, "error");
    return;
  }
  showNotice("Event, packages and photos saved.", "success");
}

function renderGallery(images) {
  galleryList.replaceChildren();
  if (!images.length) {
    const empty = document.createElement("p");
    empty.className = "admin-empty";
    empty.textContent = "No gallery images yet.";
    galleryList.append(empty);
    return;
  }

  images.forEach((image) => {
    const card = document.createElement("article");
    card.className = "admin-gallery-item";
    const photo = document.createElement("img");
    photo.src = image.image_url;
    photo.alt = image.alt_text;
    photo.loading = "lazy";
    const details = document.createElement("div");
    details.className = "admin-gallery-details";
    const caption = document.createElement("strong");
    caption.textContent = image.caption;
    const state = document.createElement("span");
    state.textContent = image.is_published ? "Visible on site" : "Hidden from site";
    details.append(caption, state);

    const actions = document.createElement("div");
    actions.className = "admin-gallery-actions";
    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "button button-outline";
    toggle.textContent = image.is_published ? "Hide" : "Publish";
    toggle.addEventListener("click", async () => {
      try {
        await adminRequest(`/api/admin/gallery/${encodeURIComponent(image.id)}`, {
          method: "PATCH",
          body: { is_published: !image.is_published }
        });
        await loadGallery();
        showNotice("Gallery visibility updated.", "success");
      } catch (error) {
        showNotice(`Could not update gallery visibility: ${error.message}`, "error");
      }
    });

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "admin-remove";
    remove.textContent = "Delete";
    remove.addEventListener("click", () => deleteGalleryImage(image));
    actions.append(toggle, remove);
    card.append(photo, details, actions);
    galleryList.append(card);
  });
}

async function deleteGalleryImage(image) {
  if (!window.confirm(`Delete “${image.caption}” from the gallery?`)) return;
  try {
    const result = await adminRequest(`/api/admin/gallery/${encodeURIComponent(image.id)}`, {
      method: "DELETE"
    });
    await loadGallery();
    showNotice(
      result.cleanupError
        ? `Gallery entry deleted; image cleanup failed: ${result.cleanupError}`
        : "Gallery image deleted.",
      result.cleanupError ? "error" : "success"
    );
  } catch (error) {
    showNotice(`Could not delete gallery image: ${error.message}`, "error");
  }
}

async function loadGallery() {
  galleryCache = await adminRequest("/api/admin/gallery");
  renderGallery(galleryCache);
  renderEventPhotos(eventForm.elements.id.value);
}

async function saveGalleryImage(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const formData = new FormData(form);
  const file = formData.get("image");
  if (!(file instanceof File) || !file.size) {
    showNotice("Choose an image to upload.", "error");
    return;
  }

  const eventId = String(formData.get("event_id") || "");
  if (eventId && galleryCache.filter((image) => image.event_id === eventId).length >= 5) {
    showNotice("This event already has five slideshow photos. Remove one before adding another.", "error");
    return;
  }

  showNotice("Uploading gallery image…");
  const image = await uploadImage(file, "gallery");
  await adminRequest("/api/admin/gallery", {
    method: "POST",
    body: {
      caption: String(formData.get("caption") || "").trim(),
      alt_text: String(formData.get("alt_text") || "").trim(),
      event_id: String(formData.get("event_id") || "") || null,
      sort_order: Number(formData.get("sort_order")) || 0,
      is_published: formData.get("is_published") === "on",
      image_url: image.image_url,
      image_path: image.image_path
    }
  });

  form.reset();
  form.elements.sort_order.value = "0";
  form.elements.is_published.checked = true;
  await loadGallery();
  showNotice("Gallery image uploaded.", "success");
}

async function showWorkspace(authenticated) {
  if (!authenticated) {
    workspace.hidden = true;
    signOutButton.hidden = true;
    loginForm.hidden = false;
    return;
  }

  showNotice("Loading site content…");
  loginForm.hidden = true;
  setupPanel.hidden = true;
  workspace.hidden = false;
  signOutButton.hidden = false;
  try {
    await loadEvents();
    await loadGallery();
    if (eventsCache.length) await selectEvent(eventsCache[0].id);
    else resetEventForm();
    showNotice("Signed in. Published changes appear on the website.", "success");
  } catch (error) {
    showNotice(`Could not load site content: ${error.message}`, "error");
  }
}

async function initializeAdmin() {
  try {
    const session = await adminRequest("/api/admin/session");
    if (!session.configured) {
      showAdminSetup("Configure the admin and Supabase service variables in Railway to enable site management.");
      return;
    }
    setupPanel.hidden = true;
    loginForm.hidden = false;
    await showWorkspace(session.authenticated);
  } catch (error) {
    showAdminSetup(`Could not check the admin service: ${error.message}`);
  }
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  showNotice("Signing in…");
  const data = new FormData(loginForm);
  try {
    await adminRequest("/api/admin/login", {
      method: "POST",
      body: {
        username: String(data.get("username") || "").trim(),
        password: String(data.get("password") || "")
      }
    });
    loginForm.reset();
    await showWorkspace(true);
  } catch (error) {
    showNotice(`Could not sign in: ${error.message}`, "error");
  }
});

signOutButton.addEventListener("click", async () => {
  try {
    await adminRequest("/api/admin/logout", { method: "POST", body: {} });
    await showWorkspace(false);
    showNotice("You have signed out.", "success");
  } catch (error) {
    showNotice(`Could not sign out: ${error.message}`, "error");
  }
});

document.querySelector("#new-event").addEventListener("click", resetEventForm);
document.querySelector("#add-package").addEventListener("click", () => addPackageRow({}));
eventForm.addEventListener("submit", async (event) => {
  try {
    await saveEvent(event);
  } catch (error) {
    showNotice(`Could not save event: ${error.message}`, "error");
  }
});
document.querySelector("#gallery-form").addEventListener("submit", async (event) => {
  try {
    await saveGalleryImage(event);
  } catch (error) {
    showNotice(`Could not upload gallery image: ${error.message}`, "error");
  }
});

eventForm.elements.title.addEventListener("input", () => {
  if (!slugWasEdited) eventForm.elements.slug.value = slugify(eventForm.elements.title.value);
});
eventForm.elements.slug.addEventListener("input", () => {
  slugWasEdited = true;
  eventForm.elements.slug.value = slugify(eventForm.elements.slug.value);
});
eventForm.elements.image.addEventListener("change", () => {
  const file = eventForm.elements.image.files[0];
  if (!file) return;
  const preview = document.querySelector("#event-image-preview");
  preview.src = URL.createObjectURL(file);
  preview.alt = `${eventForm.elements.title.value || "Event"} image preview`;
  preview.hidden = false;
});
eventPhotoInput.addEventListener("change", () => {
  renderEventPhotos(eventForm.elements.id.value);
});

document.querySelectorAll("[data-admin-tab]").forEach((button) => {
  button.addEventListener("click", () => {
    const tabName = button.dataset.adminTab;
    document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
      const active = tab === button;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll("[data-admin-panel]").forEach((panel) => {
      const active = panel.dataset.adminPanel === tabName;
      panel.classList.toggle("is-active", active);
      panel.hidden = !active;
    });
  });
});

initializeAdmin();
