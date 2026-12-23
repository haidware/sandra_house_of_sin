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
const eventPhotoUploadButton = document.querySelector("#upload-event-photo");
let eventsCache = [];
let galleryCache = [];
let currentEventImage = { url: "", path: "" };
let slugWasEdited = false;
const defaultInfoCards = [
  {
    title: "ROLES & ETIQUETTE",
    items: [
      "Adults 18+ only",
      "Consent is required for every interaction",
      "Respect boundaries and privacy",
      "No pressure; participation is your choice"
    ]
  },
  {
    title: "ENTRY & LOCATION",
    items: [
      "Event gate fee included",
      "Event location: {location}",
      "{hotel_details}",
      "Adults 18+ only"
    ]
  },
  {
    title: "WHAT TO EXPECT",
    items: [
      "A hosted welcome from Sandra",
      "Live entertainment and music",
      "Time to meet, dance and celebrate",
      "Respect, consent and privacy"
    ]
  }
];
const infoCardKeys = ["roles", "entry", "expectations"];

function setInfoCards(cards) {
  infoCardKeys.forEach((key, index) => {
    const card = Array.isArray(cards) ? cards[index] : null;
    const fallback = defaultInfoCards[index];
    eventForm.elements[`info_${key}_title`].value =
      typeof card?.title === "string" ? card.title : fallback.title;
    eventForm.elements[`info_${key}_items`].value =
      Array.isArray(card?.items) ? card.items.join("\n") : fallback.items.join("\n");
  });
}

function readInfoCards() {
  return infoCardKeys.map((key) => ({
    title: eventForm.elements[`info_${key}_title`].value.trim(),
    items: eventForm.elements[`info_${key}_items`].value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean)
  }));
}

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
  row.dataset.packageId = packageData.id || "";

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

  const bookingUrlLabel = document.createElement("label");
  bookingUrlLabel.className = "field-wide";
  bookingUrlLabel.textContent = "External booking URL (optional)";
  bookingUrlLabel.title = "Use an HTTPS link to send guests to a partner checkout for this package.";
  const bookingUrlInput = document.createElement("input");
  bookingUrlInput.type = "url";
  bookingUrlInput.maxLength = 2048;
  bookingUrlInput.placeholder = "https://...";
  bookingUrlInput.dataset.packageBookingUrl = "";
  bookingUrlInput.value = packageData.booking_url || "";
  bookingUrlLabel.append(bookingUrlInput);

  const removeButton = document.createElement("button");
  removeButton.type = "button";
  removeButton.className = "admin-remove";
  removeButton.textContent = "Remove package";
  removeButton.addEventListener("click", () => row.remove());

  row.append(
    nameLabel,
    priceLabel,
    descriptionLabel,
    inclusionsLabel,
    bookingUrlLabel,
    removeButton
  );
  packageList.append(row);
}

function resetEventForm() {
  eventForm.reset();
  setInfoCards();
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
  eventPhotoCount.textContent = `${photos.length} / 5 photos${selectedCount ? " · 1 selected" : ""}`;
  eventPhotoCount.classList.toggle("is-over-limit", photos.length >= 5);
  eventPhotoInput.disabled = !eventId || photos.length >= 5;
  eventPhotoUploadButton.disabled = !eventId || photos.length >= 5 || selectedCount !== 1;
  eventPhotoHelp.textContent = !eventId
    ? "Save a new event first, then upload its slideshow photos here."
    : photos.length >= 5
      ? "This event has five photos. Remove one before uploading another."
      : "Choose one photo and upload it now. Repeat to add more, up to five. Remove photos here or manage visibility in Gallery.";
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
  setInfoCards(event.info_cards);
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

function readPackages() {
  return Array.from(packageList.querySelectorAll(".package-editor-row")).map((row, index) => {
    const name = row.querySelector("[data-package-name]").value.trim();
    const price = Number(row.querySelector("[data-package-price]").value);
    const description = row.querySelector("[data-package-description]").value.trim();
    const inclusions = row.querySelector("[data-package-inclusions]").value
      .split(/\r?\n/)
      .map((item) => item.trim())
      .filter(Boolean);
    const bookingUrl = row.querySelector("[data-package-booking-url]").value.trim();
    return {
      name,
      slug: slugify(name),
      price,
      description,
      inclusions,
      booking_url: bookingUrl,
      sort_order: index + 1
    };
  });
}

async function saveEvent(event) {
  event.preventDefault();
  if (eventPhotoInput.files.length) {
    showNotice("Upload the selected slideshow photo before saving event changes.", "error");
    return;
  }
  showNotice("Saving event and packages…");
  const formData = new FormData(eventForm);
  const title = String(formData.get("title") || "").trim();
  const slug = slugify(String(formData.get("slug") || ""));
  const packages = readPackages();
  const infoCards = readInfoCards();
  if (!title || !slug) {
    showNotice("Enter an event name and a valid page slug.", "error");
    return;
  }
  if (infoCards.some((card) => !card.title || !card.items.length)) {
    showNotice("Each event information card needs a heading and at least one bullet point.", "error");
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
      info_cards: infoCards,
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

  await loadEvents();
  await loadGallery();
  await selectEvent(savedEvent.id);
  showNotice("Event and package updates saved.", "success");
}

async function uploadEventPhotoImmediately() {
  const eventId = eventForm.elements.id.value;
  const file = eventPhotoInput.files[0];
  if (!eventId) {
    showNotice("Save the event before uploading slideshow photos.", "error");
    return;
  }
  if (!file) {
    showNotice("Choose one photo to upload.", "error");
    return;
  }

  const existingPhotos = galleryCache.filter((image) => image.event_id === eventId);
  if (existingPhotos.length >= 5) {
    showNotice("This event already has five slideshow photos. Remove one before adding another.", "error");
    renderEventPhotos(eventId);
    return;
  }

  const title = eventForm.elements.title.value.trim() || "Event";
  const caption = file.name.replace(/\.[^.]+$/, "").slice(0, 160) || `${title} photo`;
  const sortOrder = Math.max(0, ...existingPhotos.map((image) => Number(image.sort_order) || 0)) + 1;
  eventPhotoInput.disabled = true;
  eventPhotoUploadButton.disabled = true;
  showNotice("Uploading event photo…");
  try {
    validateImageFile(file);
    const image = await uploadImage(file, "gallery");
    await adminRequest("/api/admin/gallery", {
      method: "POST",
      body: {
        caption,
        alt_text: `${title}: ${caption}`.slice(0, 240),
        event_id: eventId,
        sort_order: sortOrder,
        is_published: true,
        image_url: image.image_url,
        image_path: image.image_path
      }
    });
    eventPhotoInput.value = "";
    try {
      await loadGallery();
    } catch (error) {
      showNotice(`Photo uploaded, but the list could not be refreshed: ${error.message}`, "error");
      return;
    }
    showNotice("Event photo uploaded.", "success");
  } catch (error) {
    showNotice(`Could not upload event photo: ${error.message}`, "error");
  } finally {
    renderEventPhotos(eventId);
  }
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
    await loadStaffCodeStatus();
    if (eventsCache.length) await selectEvent(eventsCache[0].id);
    else resetEventForm();
    showNotice("Signed in. Published changes appear on the website.", "success");
  } catch (error) {
    showNotice(`Could not load site content: ${error.message}`, "error");
  }
}

async function loadStaffCodeStatus() {
  const status = await adminRequest("/api/admin/tickets/staff-code");
  const message = document.querySelector("#ticket-staff-code-status");
  message.textContent = status.configured
    ? `A staff code is active${status.updated_at ? ` (last rotated ${new Date(status.updated_at).toLocaleString()})` : ""}.`
    : "No staff code has been generated.";
}

async function loadTicketSalesSummary() {
  const refreshButton = document.querySelector("#ticket-sales-refresh");
  const totals = document.querySelector("#ticket-sales-totals");
  const summary = document.querySelector("#ticket-sales-summary");
  const status = document.querySelector("#ticket-sales-status");
  refreshButton.disabled = true;
  status.classList.remove("is-error");
  status.textContent = "Loading ticket counts…";
  summary.replaceChildren();
  totals.replaceChildren();
  try {
    const data = await adminRequest("/api/admin/tickets/summary");
    const numberFormat = new Intl.NumberFormat();
    for (const [label, value] of [
      ["Sold", data.total_sold],
      ["Unsold", data.total_unsold]
    ]) {
      const metric = document.createElement("article");
      metric.className = "ticket-sales-total";
      const heading = document.createElement("span");
      heading.textContent = label;
      const count = document.createElement("strong");
      count.textContent = numberFormat.format(value);
      metric.append(heading, count);
      totals.append(metric);
    }

    status.textContent = "Counts cover House of Sin ticket QR sales only. Partner-booking sales and entry scans are managed externally and are not included.";
    if (!data.rows.length) {
      summary.textContent = "No event packages found.";
      return;
    }
    for (const row of data.rows) {
      const card = document.createElement("article");
      card.className = "ticket-sales-row";
      const heading = document.createElement("h3");
      heading.textContent = `${row.event_title} · ${row.package_name}${row.external_booking ? " · Partner-managed" : ""}`;
      const counts = document.createElement("div");
      counts.className = "ticket-sales-counts";
      for (const [label, value] of [["Sold", row.sold], ["Unsold", row.unsold]]) {
        const count = document.createElement("p");
        const countLabel = document.createElement("span");
        countLabel.textContent = label;
        const countValue = document.createElement("strong");
        countValue.textContent = numberFormat.format(value);
        count.append(countLabel, countValue);
        counts.append(count);
      }
      card.append(heading, counts);
      summary.append(card);
    }
  } catch (error) {
    status.classList.add("is-error");
    status.textContent = `Could not load ticket counts: ${error.message}`;
  } finally {
    refreshButton.disabled = false;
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
document.querySelector("#event-ticket-qr-generate").addEventListener("click", async () => {
  const button = document.querySelector("#event-ticket-qr-generate");
  const printButton = document.querySelector("#event-ticket-qr-print");
  const quantityInput = document.querySelector("#event-ticket-qr-quantity");
  const resultElement = document.querySelector("#event-ticket-qr-result");
  const eventSlug = eventForm.elements.slug.value.trim();
  const quantity = Number(quantityInput.value);
  if (!eventForm.elements.id.value || !eventSlug) {
    showNotice("Save the event and its packages before generating printable tickets.", "error");
    return;
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 100) {
    showNotice("Choose a ticket batch size between 1 and 100.", "error");
    return;
  }

  button.disabled = true;
  button.textContent = "Generating tickets…";
  printButton.hidden = true;
  resultElement.hidden = true;
  resultElement.replaceChildren();
  try {
    const result = await adminRequest("/api/admin/tickets/event-qr", {
      method: "POST",
      body: { event_slug: eventSlug, quantity }
    });
    const usesDarkRoomTicketDesign = result.event_slug === "the-dark-room-event-with-strippers-and-hos-ladies";
    const instructions = document.createElement("p");
    instructions.className = "ticket-print-instructions";
    instructions.textContent = usesDarkRoomTicketDesign
      ? "The Dark Room tickets use the supplied print design with each ticket's Standard and Premium QRs placed over the original QR positions. Partner-booking QRs open the external booking site; partner sales are not included in House of Sin counts."
      : "House of Sin package QRs use staff payment and entry scanning. Partner-booking QRs open the external booking site, where the partner issues and validates its ticket. Partner sales are not included in House of Sin ticket counts.";
    const ticketList = document.createElement("div");
    ticketList.className = `package-qr-ticket-list${usesDarkRoomTicketDesign ? " package-qr-ticket-list--artwork" : ""}`;
    for (const ticket of result.tickets) {
      const card = document.createElement("figure");
      card.className = "package-qr-ticket";
      if (usesDarkRoomTicketDesign && ticket.options.length === 2) {
        card.classList.add("package-qr-ticket--artwork");
        const standardOption = ticket.options.find((option) => option.package_slug === "standard")
          || ticket.options[0];
        const premiumOption = ticket.options.find((option) => option.package_slug === "premium")
          || ticket.options[1];
        const artwork = document.createElement("div");
        artwork.className = "package-qr-ticket-artwork";
        const imageSources = [
          {
            src: "assets/the-dark-room-ticket-template.jpeg",
            alt: `The Dark Room physical ticket design, ticket ${ticket.number}`,
            className: "package-qr-ticket-artwork-background"
          },
          {
            src: standardOption.qr_code,
            alt: `Standard package QR for ${result.event_title}, ticket ${ticket.number}`,
            className: "package-qr-ticket-artwork-qr package-qr-ticket-artwork-qr--standard"
          },
          {
            src: premiumOption.qr_code,
            alt: `Premium package QR for ${result.event_title}, ticket ${ticket.number}`,
            className: "package-qr-ticket-artwork-qr package-qr-ticket-artwork-qr--premium"
          }
        ];
        const images = await Promise.all(imageSources.map(({ src, alt, className }) => new Promise((resolve, reject) => {
          const image = document.createElement("img");
          image.className = className;
          image.alt = alt;
          image.addEventListener("load", () => resolve(image), { once: true });
          image.addEventListener("error", () => reject(new Error("Could not load the ticket artwork or a package QR.")), { once: true });
          image.src = src;
        })));
        artwork.append(...images);
        card.append(artwork);
        ticketList.append(card);
        continue;
      }

      const heading = document.createElement("figcaption");
      heading.className = "ticket-print-heading";
      heading.textContent = `${result.event_title} · ADMIT ONE · Ticket ${ticket.number}`;
      const options = document.createElement("div");
      options.className = "package-qr-options";
      ticket.options.forEach((option) => {
        const optionCard = document.createElement("div");
        optionCard.className = "package-qr-option";
        const label = document.createElement("strong");
        label.textContent = option.package_name;
        if (option.booking_url) label.textContent += " · Partner booking";
        const amount = document.createElement("span");
        amount.textContent = `₦${Number(option.amount).toLocaleString("en-NG")}`;
        const image = document.createElement("img");
        image.src = option.qr_code;
        image.alt = `${option.package_name} ticket QR for ${result.event_title}, ticket ${ticket.number}`;
        const download = document.createElement("a");
        download.href = option.qr_code;
        download.download = `${eventSlug}-ticket-${ticket.number}-${slugify(option.package_name)}.png`;
        download.textContent = "Download QR";
        const note = document.createElement("small");
        note.textContent = option.booking_url
          ? "Opens partner booking; partner issues and scans the final ticket."
          : "House of Sin ticket; staff confirms payment and checks entry.";
        optionCard.append(label, amount, image, download, note);
        options.append(optionCard);
      });
      card.append(heading, options);
      ticketList.append(card);
    }
    resultElement.append(instructions, ticketList);
    resultElement.hidden = false;
    printButton.hidden = false;
    showNotice(`${result.tickets.length} printable ticket${result.tickets.length === 1 ? "" : "s"} generated.`, "success");
  } catch (error) {
    showNotice(`Could not generate printable tickets: ${error.message}`, "error");
  } finally {
    button.disabled = false;
    button.textContent = "Generate ticket batch";
  }
});
document.querySelector("#event-ticket-qr-print").addEventListener("click", () => window.print());
document.querySelector("#ticket-staff-generate-code").addEventListener("click", async () => {
  const button = document.querySelector("#ticket-staff-generate-code");
  const output = document.querySelector("#ticket-staff-code-result");
  button.disabled = true;
  output.textContent = "Generating a new staff code…";
  try {
    const result = await adminRequest("/api/admin/tickets/staff-code", {
      method: "POST",
      body: {}
    });
    output.textContent = `Share this code privately. It is shown only once: ${result.code}`;
    await loadStaffCodeStatus();
  } catch (error) {
    output.textContent = `Could not generate staff code: ${error.message}`;
  } finally {
    button.disabled = false;
  }
});
document.querySelector("#ticket-sales-refresh").addEventListener("click", loadTicketSalesSummary);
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
eventPhotoUploadButton.addEventListener("click", uploadEventPhotoImmediately);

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
    if (tabName === "tickets") loadTicketSalesSummary();
  });
});

initializeAdmin();
