(function () {
  const client = window.sandraSupabase;
  const eventPhotoStates = new WeakMap();

  const eventUrl = (event) => `a-night-with-sandra.html?event=${encodeURIComponent(event.slug)}`;
  const imageUrl = (url) => url || "assets/a-night-with-sandra-poster.png";
  const safeHotelUrl = (value) => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  };
  const dateLabel = (value) => value
    ? new Date(`${value}T00:00:00`).toLocaleDateString("en-NG", { dateStyle: "long" })
    : "";
  const priceLabel = (value) => `₦${Number(value).toLocaleString("en-NG")}`;
  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function setEventPhotoSlides(slides) {
    const carousel = document.querySelector("#event-photo-carousel");
    const image = document.querySelector("#event-photo-image");
    const caption = document.querySelector("#event-photo-caption");
    const counter = document.querySelector("#event-photo-counter");
    const expandButton = document.querySelector("#event-photo-expand");
    const lightbox = document.querySelector("#event-photo-lightbox");
    const lightboxImage = document.querySelector("#event-photo-lightbox-image");
    const lightboxCaption = document.querySelector("#event-photo-lightbox-caption");
    const lightboxCounter = document.querySelector("#event-photo-lightbox-counter");
    const lightboxNavigation = lightbox && lightbox.querySelectorAll("[data-lightbox-step]");
    const section = carousel && carousel.closest(".event-photo-section");
    const controls = carousel && carousel.querySelector(".event-photo-controls");
    const dots = carousel && carousel.querySelector(".event-photo-dots");
    if (!carousel || !image || !caption || !counter || !expandButton || !lightbox
      || !lightboxImage || !lightboxCaption || !lightboxCounter || !lightboxNavigation.length
      || !section || !controls || !dots) return;

    const photos = slides.filter((photo) => photo.image_url).slice(0, 5);
    dots.replaceChildren();
    if (!photos.length) {
      section.hidden = true;
      controls.hidden = true;
      image.removeAttribute("src");
      caption.textContent = "";
      counter.textContent = "";
      carousel.dataset.slideCount = "0";
      return;
    }

    section.hidden = false;
    eventPhotoStates.set(carousel, { photos, activeIndex: 0 });
    const show = (nextIndex) => {
      const state = eventPhotoStates.get(carousel);
      state.activeIndex = (nextIndex + state.photos.length) % state.photos.length;
      const photo = state.photos[state.activeIndex];
      image.src = photo.image_url;
      image.alt = photo.alt_text || photo.caption || "Event photo";
      expandButton.setAttribute("aria-label", `Expand event photo: ${image.alt}`);
      caption.textContent = photo.caption || "";
      counter.textContent = `${state.activeIndex + 1} / ${state.photos.length}`;
      lightboxImage.src = image.src;
      lightboxImage.alt = image.alt;
      lightboxCaption.textContent = caption.textContent;
      lightboxCaption.hidden = !caption.textContent;
      lightboxCounter.textContent = counter.textContent;
      dots.querySelectorAll("[data-event-photo-goto]").forEach((dot, index) => {
        const active = index === state.activeIndex;
        dot.classList.toggle("is-active", active);
        dot.setAttribute("aria-pressed", String(active));
      });
    };

    if (!carousel.dataset.controlsReady) {
      controls.addEventListener("click", (event) => {
        const button = event.target.closest("button");
        if (!button) return;
        const state = eventPhotoStates.get(carousel);
        if (!state) return;
        if (button.hasAttribute("data-event-photo-step")) {
          show(state.activeIndex + Number(button.dataset.eventPhotoStep));
        } else if (button.hasAttribute("data-event-photo-goto")) {
          show(Number(button.dataset.eventPhotoGoto));
        }
      });
      expandButton.addEventListener("click", () => {
        lightbox.showModal();
      });
      lightbox.addEventListener("click", (event) => {
        const button = event.target.closest("[data-lightbox-step]");
        if (button) {
          const state = eventPhotoStates.get(carousel);
          if (state) show(state.activeIndex + Number(button.dataset.lightboxStep));
          return;
        }
        if (event.target === lightbox) lightbox.close();
      });
      lightbox.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          lightbox.close();
        } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const state = eventPhotoStates.get(carousel);
          if (state) show(state.activeIndex + (event.key === "ArrowLeft" ? -1 : 1));
        }
      });
      let swipeStartX = null;
      lightbox.addEventListener("pointerdown", (event) => {
        if (event.pointerType === "touch") swipeStartX = event.clientX;
      });
      lightbox.addEventListener("pointerup", (event) => {
        if (swipeStartX === null) return;
        const distance = event.clientX - swipeStartX;
        swipeStartX = null;
        if (Math.abs(distance) < 50) return;
        const state = eventPhotoStates.get(carousel);
        if (state) show(state.activeIndex + (distance < 0 ? 1 : -1));
      });
      lightbox.addEventListener("pointercancel", () => {
        swipeStartX = null;
      });
      carousel.dataset.controlsReady = "true";
    }

    lightboxNavigation.forEach((button) => {
      button.hidden = photos.length < 2;
    });
    photos.forEach((photo, index) => {
      const dot = element("button");
      dot.type = "button";
      dot.dataset.eventPhotoGoto = String(index);
      dot.setAttribute("aria-label", `Show event photo ${index + 1}`);
      dot.setAttribute("aria-pressed", String(index === 0));
      if (index === 0) dot.classList.add("is-active");
      dots.append(dot);
    });
    controls.hidden = photos.length < 2;

    show(0);
    carousel.dataset.slideCount = String(photos.length);
  }

  setEventPhotoSlides([]);
  if (!client) return;

  async function getPublishedEvents() {
    const { data, error } = await client
      .from("events")
      .select("*")
      .eq("is_published", true)
      .order("is_featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) {
      console.error("Could not load published events from Supabase:", error.message);
      return null;
    }
    return data || [];
  }

  async function getEventPackages(eventId) {
    const { data, error } = await client
      .from("event_packages")
      .select("*")
      .eq("event_id", eventId)
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    if (error) {
      console.error("Could not load event packages from Supabase:", error.message);
      return null;
    }
    return data || [];
  }

  function createEventImage(event, className) {
    const image = element("img", className);
    image.src = imageUrl(event.image_url);
    image.alt = event.title;
    image.loading = "lazy";
    return image;
  }

  function renderHome(events) {
    const calendar = document.querySelector("#party-calendar tbody");
    if (!calendar) return;
    const datedEvents = events.filter((event) => event.event_date);
    calendar.replaceChildren(...datedEvents.map((event) => {
      const row = element("tr");
      const nameCell = element("td");
      const nameLink = element("a", "", event.title);
      nameLink.href = eventUrl(event);
      nameCell.append(nameLink);

      const dateCell = element("td");
      const date = element("time", "", dateLabel(event.event_date));
      date.dateTime = event.event_date;
      dateCell.append(date);

      const locationCell = element("td", "", event.location || event.hotel_name || "Undisclosed");
      const actionCell = element("td");
      const detailsLink = element("a", "calendar-view-link", "View event →");
      detailsLink.href = eventUrl(event);
      actionCell.append(detailsLink);
      row.append(nameCell, dateCell, locationCell, actionCell);
      return row;
    }));
  }

  function renderEventsList(events) {
    const list = document.querySelector(".events-list");
    if (!list) return;
    list.replaceChildren(...events.map((event, index) => {
      const row = element("article", `events-row${index === 0 ? " featured" : ""}`);
      const image = createEventImage(event);
      const copy = element("div", "events-row-copy");
      copy.append(element("span", "", index === 0 ? "FEATURED EVENT" : "UPCOMING"));
      copy.append(element("h2", "", event.title));
      const summary = element("p", "", event.summary);
      const eventDate = dateLabel(event.event_date);
      if (eventDate) summary.append(document.createTextNode(` ${eventDate}.`));
      const eventLocation = event.location || event.hotel_name;
      if (eventLocation) {
        summary.append(document.createElement("br"));
        summary.append(document.createTextNode(`Location: ${eventLocation}`));
      }
      copy.append(summary);
      const actions = element("div", "event-actions");
      const detailsLink = element("a", "button button-gold", "View more");
      detailsLink.href = eventUrl(event);
      actions.append(detailsLink);
      if (event.slug.startsWith("strippers-night-with-sandra")) {
        const hotelUrl = safeHotelUrl(event.hotel_booking_url);
        if (hotelUrl) {
          const hotelLink = element("a", "button button-outline", "Book hotel");
          hotelLink.href = hotelUrl;
          hotelLink.target = "_blank";
          hotelLink.rel = "noopener noreferrer";
          actions.append(hotelLink);
        }
      } else {
        const bookLink = element("a", "button button-outline", "Book now");
        bookLink.href = eventUrl(event) + "#event-packages";
        actions.append(bookLink);
      }
      copy.append(actions);
      row.append(image, copy);
      return row;
    }));
  }

  function renderGallery(images) {
    const grid = document.querySelector(".gallery-grid");
    if (!grid) return;
    grid.replaceChildren(...images.map((image) => {
      const item = element("a");
      item.href = image.events && image.events.slug
        ? `a-night-with-sandra.html?event=${encodeURIComponent(image.events.slug)}`
        : image.image_url;
      const photo = element("img");
      photo.src = image.image_url;
      photo.alt = image.alt_text || image.caption;
      photo.loading = "lazy";
      item.append(photo, element("span", "", image.caption));
      return item;
    }));
  }

  function renderPackageCards(container, event, packages) {
    if (!container) return;
    if (!packages.length) {
      container.replaceChildren(element("p", "package-empty", "Packages for this event will be announced soon."));
      return;
    }
    container.replaceChildren(...packages.map((item, index) => {
      const card = element("article", `package-card${item.slug === "premium" || index === 1 ? " premium" : ""}`);
      const label = element("div", "package-label");
      label.append(element("span", "", `${String(index + 1).padStart(2, "0")} · ${item.name}`));
      label.append(element("span", "", item.description || event.title));
      const title = element("h2", "", `The ${item.name}`);
      const price = element("p", "price", priceLabel(item.price));
      const inclusions = element("ul");
      (item.inclusions || []).forEach((inclusion) => inclusions.append(element("li", "", inclusion)));
      const button = element("button", "button button-gold", `Book ${item.name}`);
      button.type = "button";
      button.dataset.bookPackage = "";
      button.dataset.packageSlug = item.slug;
      button.dataset.packageName = item.name;
      button.dataset.packagePrice = String(item.price);
      button.dataset.packageBookingUrl = safeHotelUrl(item.booking_url);
      card.append(label, title, price, inclusions, button);
      return card;
    }));
  }

  async function getEvent(slug) {
    const { data, error } = await client
      .from("events")
      .select("*")
      .eq("slug", slug)
      .eq("is_published", true)
      .maybeSingle();
    if (error) {
      console.error("Could not load event from Supabase:", error.message);
      return null;
    }
    return data;
  }

  async function renderEventDetail(defaultEvent, galleryImages) {
    const hero = document.querySelector(".event-detail-hero");
    const pagePackages = document.querySelector(".package-cards");
    if (!hero && !pagePackages) return;
    const requestedSlug = new URLSearchParams(window.location.search).get("event");
    const event = requestedSlug
      ? await getEvent(requestedSlug)
      : defaultEvent;
    if (!event) return;
    document.title = `${event.title} | Sandra's House of Sin`;

    const packages = await getEventPackages(event.id);
    if (!packages) return;

    const packageSection = document.querySelector("#event-packages");
    if (packageSection) packageSection.dataset.eventSlug = event.slug;
    const eventImages = (galleryImages || []).filter((image) =>
      image.is_published && image.event_id === event.id
    );
    const uniqueImages = new Map();
    eventImages.forEach((image) => {
      if (image.image_url && !uniqueImages.has(image.image_url)) {
        uniqueImages.set(image.image_url, image);
      }
    });
    setEventPhotoSlides(Array.from(uniqueImages.values()).slice(0, 5));

    if (hero) {
      const image = hero.querySelector("img");
      if (image) {
        image.src = imageUrl(event.image_url);
        image.alt = `${event.title} event image`;
      }
      const heading = hero.querySelector("h1");
      if (heading) heading.textContent = event.title;
      const summary = hero.querySelector("#event-summary");
      if (summary) summary.textContent = event.summary;
      const meta = hero.querySelector("#event-date-location");
      if (meta) {
        const eventDate = dateLabel(event.event_date);
        const location = event.location || event.hotel_name || "Location to be announced";
        meta.textContent = [eventDate, location].filter(Boolean).join(" · ");
      }
      const hotelLink = hero.querySelector("#hotel-booking-link");
      if (hotelLink) {
        const hotelUrl = safeHotelUrl(event.hotel_booking_url);
        if (hotelUrl) {
          hotelLink.href = hotelUrl;
          hotelLink.hidden = false;
        } else {
          hotelLink.hidden = true;
          hotelLink.removeAttribute("href");
        }
      }
      if (event.slug.startsWith("strippers-night-with-sandra")) {
        const navCta = document.querySelector(".nav-cta");
        const hotelUrl = safeHotelUrl(event.hotel_booking_url);
        if (navCta) {
          navCta.href = hotelUrl || "#event-flow";
          navCta.textContent = hotelUrl ? "Book hotel ↗" : "Event details ↓";
          if (hotelUrl) {
            navCta.target = "_blank";
            navCta.rel = "noopener noreferrer";
          }
        }
      }
    }

    const flow = document.querySelector(".flow-cards");
    if (flow && event.write_up) {
      const writeUp = element("div", "event-writeup");
      event.write_up.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
        .forEach((part) => writeUp.append(element("p", "", part)));
      flow.replaceWith(writeUp);
    }

    const infoCardContainer = document.querySelector(".includes-grid");
    const infoCards = event.info_cards;
    if (infoCardContainer && Array.isArray(infoCards) && infoCards.length === 3
      && infoCards.every((card) => card && typeof card.title === "string" && Array.isArray(card.items))) {
      const hotelDetails = event.hotel_name
        ? `Hotel: ${event.hotel_name}`
        : "Hotel details are shared with confirmed guests";
      infoCardContainer.replaceChildren(...infoCards.map((card) => {
        const article = element("article");
        article.append(element("p", "kicker", card.title));
        const list = element("ul");
        card.items.filter((item) => typeof item === "string" && item.trim()).forEach((item) => {
          const itemText = item
            .replace(/\{location\}/g, event.location || "Undisclosed")
            .replace(/\{hotel_details\}/g, hotelDetails);
          list.append(element("li", "", itemText));
        });
        article.append(list);
        return article;
      }));
    } else {
      const hotelList = document.querySelector(".includes-grid article:nth-child(2) ul");
      if (hotelList) {
        const locationItem = hotelList.children[1];
        if (locationItem) locationItem.textContent = `Event location: ${event.location || "Undisclosed"}`;
        const hotelItem = hotelList.children[2];
        if (hotelItem) hotelItem.textContent = event.hotel_name
          ? `Hotel: ${event.hotel_name}`
          : "Hotel details are shared with confirmed guests";
      }
    }

    if (hero && pagePackages) renderPackageCards(pagePackages, event, packages);
    if (!hero && pagePackages) renderPackageCards(pagePackages, event, packages);
    if (hero && pagePackages && event.slug.startsWith("strippers-night-with-sandra")) {
      const packageSection = document.querySelector("#event-packages");
      if (packageSection) packageSection.hidden = true;
    }

    const partnerNote = document.querySelector(".partner-note");
    if (partnerNote) {
      partnerNote.textContent = event.hotel_name
        ? `Hotel: ${event.hotel_name}${safeHotelUrl(event.hotel_booking_url) ? " · Use the hotel booking link above to reserve your stay." : ""}`
        : "For undisclosed venues, location details are shared with confirmed guests.";
    }
  }

  async function renderBooking(defaultEvent) {
    const form = document.querySelector("#booking-form");
    if (!form) return;
    const requestedSlug = new URLSearchParams(window.location.search).get("event");
    const event = requestedSlug ? await getEvent(requestedSlug) : defaultEvent;
    if (!event) return;
    const packages = await getEventPackages(event.id);
    if (!packages || !packages.length) return;

    form.dataset.eventSlug = event.slug;
    const packageList = form.querySelector(".package-radio-list");
    packageList.replaceChildren(...packages.map((item, index) => {
      const label = element("label");
      const radio = element("input");
      radio.type = "radio";
      radio.name = "package";
      radio.value = item.name;
      radio.dataset.price = String(item.price);
      radio.dataset.packageSlug = item.slug;
      radio.checked = index === 0;
      const details = element("span");
      details.append(element("strong", "", item.name));
      details.append(element("small", "", item.description || (item.inclusions || []).join(" · ")));
      label.append(radio, document.createTextNode(" "), details, element("b", "", priceLabel(item.price)));
      return label;
    }));

    const eventTitle = document.querySelector("#summary-event");
    if (eventTitle) eventTitle.textContent = event.title;
    const hotelRow = document.querySelector("#summary-hotel-row");
    if (hotelRow) {
      hotelRow.hidden = !event.hotel_name;
      const value = hotelRow.querySelector("strong");
      if (value) value.textContent = event.hotel_name;
    }

    const requestedPackage = new URLSearchParams(window.location.search).get("package")
      || window.location.hash.replace("#package-", "");
    if (requestedPackage) window.selectBookingPackage(requestedPackage);
    else window.updateBookingSummary();
  }

  async function renderPublicContent() {
    const events = await getPublishedEvents();
    if (!events) return;
    if (!events.length) {
      console.error("Supabase returned no published events; static site content remains visible.");
      return;
    }

    renderHome(events);
    renderEventsList(events);

    let galleryImages = [];
    if (document.querySelector(".gallery-grid") || document.querySelector("#event-photo-carousel")) {
      const { data, error } = await client
        .from("gallery_images")
        .select("id,event_id,is_published,caption,alt_text,image_url,image_path,sort_order,events(slug)")
        .eq("is_published", true)
        .order("sort_order", { ascending: true });
      if (error) console.error("Could not load event photos from Supabase:", error.message);
      else galleryImages = data || [];
    }

    const galleryGrid = document.querySelector(".gallery-grid");
    if (galleryGrid) renderGallery(galleryImages);

    const featuredEvent = events.find((event) => event.is_featured) || events[0];
    await renderEventDetail(featuredEvent, galleryImages);
    await renderBooking(featuredEvent);
  }

  renderPublicContent().catch((error) => {
    console.error("Could not render Supabase content:", error.message);
  });
})();
