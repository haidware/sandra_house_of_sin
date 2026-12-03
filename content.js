(function () {
  const client = window.sandraSupabase;
  if (!client) return;

  const eventUrl = (event) => `a-night-with-sandra.html?event=${encodeURIComponent(event.slug)}`;
  const bookingUrl = (event, item) =>
    `booking.html?event=${encodeURIComponent(event.slug)}#package-${encodeURIComponent(item.slug)}`;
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
      const button = element("a", "button button-gold", `Book ${item.name}`);
      button.href = bookingUrl(event, item);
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

  async function renderEventDetail(defaultEvent) {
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

    const hotelList = document.querySelector(".includes-grid article:nth-child(2) ul");
    if (hotelList) {
      const locationItem = hotelList.children[1];
      if (locationItem) locationItem.textContent = `Event location: ${event.location || "Undisclosed"}`;
      const hotelItem = hotelList.children[2];
      if (hotelItem) hotelItem.textContent = event.hotel_name
        ? `Hotel: ${event.hotel_name}`
        : "Hotel details are shared with confirmed guests";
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

    const requestedPackage = window.location.hash.replace("#package-", "");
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

    const galleryGrid = document.querySelector(".gallery-grid");
    if (galleryGrid) {
      const { data: images, error } = await client
        .from("gallery_images")
        .select("id,event_id,caption,alt_text,image_url,image_path,sort_order,events(slug)")
        .eq("is_published", true)
        .order("sort_order", { ascending: true });
      if (error) console.error("Could not load gallery images from Supabase:", error.message);
      else renderGallery(images || []);
    }

    const featuredEvent = events.find((event) => event.is_featured) || events[0];
    await renderEventDetail(featuredEvent);
    await renderBooking(featuredEvent);
  }

  renderPublicContent().catch((error) => {
    console.error("Could not render Supabase content:", error.message);
  });
})();
