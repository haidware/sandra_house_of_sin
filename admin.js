const adminClient = window.sandraSupabase;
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
let eventsCache = [];
let currentEventImage = { url: "", path: "" };
let slugWasEdited = false;

function showNotice(message, type) {
  adminNotice.textContent = message;
  adminNotice.className = `admin-notice${type ? ` is-${type}` : ""}`;
}

function showAdminSetup() {
  setupPanel.hidden = false;
  loginForm.hidden = true;
  workspace.hidden = true;
  showNotice(
    window.supabase && window.supabase.createClient
      ? "Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Railway, then redeploy."
      : "Supabase could not load. Check your internet connection and reload this page.",
    "error"
  );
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
  const preview = document.querySelector("#event-image-preview");
  preview.removeAttribute("src");
  preview.hidden = true;
  document.querySelector("#event-form-title").textContent = "Add an event";
  packageList.replaceChildren();
  addPackageRow({
    name: "Standard",
    price: 40000,
    description: "Bring your chosen partner",
    inclusions: ["Event gate fee", "Hotel accommodation"]
  });
  addPackageRow({
    name: "Premium",
    price: 80000,
    description: "Premium event experience",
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
  const { data, error } = await adminClient
    .from("events")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;

  eventsCache = data || [];
  renderEventList();
  galleryEventSelect.replaceChildren(new Option("General gallery", ""));
  eventsCache.forEach((event) => {
    galleryEventSelect.add(new Option(event.title, event.id));
  });
}

async function selectEvent(eventId) {
  showNotice("", "");
  const { data: event, error } = await adminClient
    .from("events")
    .select("*")
    .eq("id", eventId)
    .single();
  if (error) {
    showNotice(error.message, "error");
    return;
  }

  const { data: packages, error: packageError } = await adminClient
    .from("event_packages")
    .select("*")
    .eq("event_id", eventId)
    .order("sort_order", { ascending: true });
  if (packageError) {
    showNotice(packageError.message, "error");
    return;
  }

  eventForm.elements.id.value = event.id;
  eventForm.elements.title.value = event.title;
  eventForm.elements.slug.value = event.slug;
  eventForm.elements.tagline.value = event.tagline || "";
  eventForm.elements.event_date.value = event.event_date || "";
  eventForm.elements.summary.value = event.summary || "";
  eventForm.elements.write_up.value = event.write_up || "";
  eventForm.elements.hotel_name.value = event.hotel_name || "";
  eventForm.elements.sort_order.value = String(event.sort_order || 0);
  eventForm.elements.is_featured.checked = event.is_featured;
  eventForm.elements.is_published.checked = event.is_published;
  eventForm.elements.image.value = "";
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
  renderEventList();
}

async function uploadImage(file, folder) {
  if (!file || !file.name || !file.size) return null;
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 8 * 1024 * 1024) throw new Error("Images must be 8 MB or smaller.");

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "-");
  const path = `${folder}/${crypto.randomUUID()}-${safeName}`;
  const { error } = await adminClient.storage
    .from("sandra-site-media")
    .upload(path, file, { cacheControl: "3600", contentType: file.type });
  if (error) throw error;

  const { data } = adminClient.storage.from("sandra-site-media").getPublicUrl(path);
  return { url: data.publicUrl, path };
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

  const eventId = String(formData.get("id") || "");
  const image = await uploadImage(formData.get("image"), "events");
  const payload = {
    title,
    slug,
    tagline: String(formData.get("tagline") || "").trim(),
    event_date: String(formData.get("event_date") || "") || null,
    summary: String(formData.get("summary") || "").trim(),
    write_up: String(formData.get("write_up") || "").trim(),
    hotel_name: String(formData.get("hotel_name") || "").trim(),
    image_url: image ? image.url : currentEventImage.url,
    image_path: image ? image.path : currentEventImage.path,
    is_featured: formData.get("is_featured") === "on",
    is_published: formData.get("is_published") === "on",
    sort_order: Number(formData.get("sort_order")) || 0
  };

  let savedEvent;
  if (eventId) {
    const { data, error } = await adminClient
      .from("events")
      .update(payload)
      .eq("id", eventId)
      .select()
      .single();
    if (error) throw error;
    savedEvent = data;
  } else {
    const { data, error } = await adminClient
      .from("events")
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    savedEvent = data;
  }

  if (packages.length) {
    const packageRows = packages.map((item) => ({ ...item, event_id: savedEvent.id, is_active: true }));
    const { error: packageError } = await adminClient
      .from("event_packages")
      .upsert(packageRows, { onConflict: "event_id,slug" });
    if (packageError) throw packageError;
  }

  let deactivateQuery = adminClient
    .from("event_packages")
    .update({ is_active: false })
    .eq("event_id", savedEvent.id);
  if (packages.length) {
    deactivateQuery = deactivateQuery.not(
      "slug",
      "in",
      `(${packages.map((item) => `"${item.slug}"`).join(",")})`
    );
  }
  const { error: deactivateError } = await deactivateQuery;
  if (deactivateError) throw deactivateError;

  await loadEvents();
  await selectEvent(savedEvent.id);
  showNotice("Event and package updates saved.", "success");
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
        const { error } = await adminClient
          .from("gallery_images")
          .update({ is_published: !image.is_published })
          .eq("id", image.id);
        if (error) {
          showNotice(error.message, "error");
          return;
        }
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
    remove.addEventListener("click", async () => {
      if (!window.confirm(`Delete “${image.caption}” from the gallery?`)) return;
      try {
        const { error } = await adminClient.from("gallery_images").delete().eq("id", image.id);
        if (error) {
          showNotice(error.message, "error");
          return;
        }
        if (image.image_path) {
          const { error: storageError } = await adminClient.storage
            .from("sandra-site-media")
            .remove([image.image_path]);
          if (storageError) {
            showNotice(`Gallery entry deleted; image cleanup failed: ${storageError.message}`, "error");
            await loadGallery();
            return;
          }
        }
        await loadGallery();
        showNotice("Gallery image deleted.", "success");
      } catch (error) {
        showNotice(`Could not delete gallery image: ${error.message}`, "error");
      }
    });
    actions.append(toggle, remove);
    card.append(photo, details, actions);
    galleryList.append(card);
  });
}

async function loadGallery() {
  const { data, error } = await adminClient
    .from("gallery_images")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;
  renderGallery(data || []);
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

  showNotice("Uploading gallery image…");
  const image = await uploadImage(file, "gallery");
  const { error } = await adminClient.from("gallery_images").insert({
    caption: String(formData.get("caption") || "").trim(),
    alt_text: String(formData.get("alt_text") || "").trim(),
    event_id: String(formData.get("event_id") || "") || null,
    sort_order: Number(formData.get("sort_order")) || 0,
    is_published: formData.get("is_published") === "on",
    image_url: image.url,
    image_path: image.path
  });
  if (error) throw error;

  form.reset();
  form.elements.sort_order.value = "0";
  form.elements.is_published.checked = true;
  await loadGallery();
  showNotice("Gallery image uploaded.", "success");
}

async function showWorkspace(session) {
  if (!session) {
    workspace.hidden = true;
    signOutButton.hidden = true;
    loginForm.hidden = false;
    return;
  }

  showNotice("Checking administrator access…");
  const { data, error } = await adminClient
    .from("site_admins")
    .select("user_id")
    .eq("user_id", session.user.id)
    .maybeSingle();
  if (error) {
    showNotice(`Could not verify admin access: ${error.message}`, "error");
    return;
  }
  if (!data) {
    try {
      const { error: signOutError } = await adminClient.auth.signOut();
      if (signOutError) {
        showNotice(`This account is not authorized to manage the site. Sign-out failed: ${signOutError.message}`, "error");
        return;
      }
      showNotice("This account is not authorized to manage the site.", "error");
    } catch (signOutError) {
      showNotice(`This account is not authorized to manage the site. Sign-out failed: ${signOutError.message}`, "error");
    }
    return;
  }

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

if (!adminClient) {
  showAdminSetup();
} else {
  loginForm.hidden = false;
  adminClient.auth.getSession()
    .then(({ data, error }) => {
      if (error) {
        showNotice(error.message, "error");
        return;
      }
      return showWorkspace(data.session);
    })
    .catch((error) => showNotice(`Could not check the current session: ${error.message}`, "error"));
  adminClient.auth.onAuthStateChange((_event, session) => {
    window.setTimeout(() => {
      showWorkspace(session).catch((error) =>
        showNotice(`Could not update admin session: ${error.message}`, "error")
      );
    }, 0);
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    showNotice("Signing in…");
    const data = new FormData(loginForm);
    try {
      const { data: result, error } = await adminClient.auth.signInWithPassword({
        email: String(data.get("email") || "").trim(),
        password: String(data.get("password") || "")
      });
      if (error) {
        showNotice(error.message, "error");
        return;
      }
      loginForm.reset();
      await showWorkspace(result.session);
    } catch (error) {
      showNotice(`Could not sign in: ${error.message}`, "error");
    }
  });

  signOutButton.addEventListener("click", async () => {
    try {
      const { error } = await adminClient.auth.signOut();
      if (error) showNotice(error.message, "error");
      else showNotice("You have signed out.", "success");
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
}
