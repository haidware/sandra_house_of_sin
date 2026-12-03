(function () {
  const client = window.sandraSupabase;
  if (!client) return;

  const eventUrl = (event) => `a-night-with-sandra.html?event=${encodeURIComponent(event.slug)}`;
  const bookingUrl = (event, item) =>
    `booking.html?event=${encodeURIComponent(event.slug)}#package-${encodeURIComponent(item.slug)}`;
  const imageUrl = (url) => url || "assets/a-night-with-sandra-poster.png";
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

  function createFeatureSlide(event, index) {
    const slide = element("article", `container home-feature-layout${index === 0 ? " is-active" : ""}`);
    slide.dataset.featureSlide = String(index);
    slide.setAttribute("aria-hidden", String(index !== 0));
    const copy = element("div", "home-feature-copy");
    const eyebrow = element("p", "eyebrow");
    eyebrow.append(element("span"), document.createTextNode(event.is_featured ? " FEATURED EVENT " : " UPCOMING EVENT "), element("span"));
    const overline = element("p", "feature-overline", event.tagline || "SANDRA'S HOUSE OF SIN");
    const title = element("h1");
    title.textContent = event.title;
    const summary = element("p", "hero-copy", event.summary);
    const flow = element("ol", "feature-flow");
    const eventDate = dateLabel(event.event_date);
    [
      eventDate || "Event details",
      event.hotel_name || "Hotel information",
      "Packages available"
    ].forEach((label, itemIndex) => {
      const item = element("li");
      item.append(element("span", "", `0${itemIndex + 1}`), document.createTextNode(` ${label}`));
      flow.append(item);
    });

    const actions = element("div", "hero-actions");
    const detailsLink = element("a", "button button-gold", "View more →");
    detailsLink.href = eventUrl(event);
    const bookLink = element("a", "button button-outline", "Book this event ↗");
    bookLink.href = eventUrl(event) + "#event-packages";
    actions.append(detailsLink, bookLink);
    copy.append(eyebrow, overline, title, summary, flow, actions);

    const posterLink = element("a", "feature-poster");
    posterLink.href = eventUrl(event);
    posterLink.setAttribute("aria-label", `View ${event.title} event details`);
    posterLink.append(createEventImage(event));
    slide.append(copy, posterLink);
    return slide;
  }

  function renderFeatureControls(events) {
    const controls = document.querySelector(".feature-controls");
    if (!controls) return;
    const previous = element("button", "feature-arrow", "←");
    previous.type = "button";
    previous.dataset.featureStep = "-1";
    previous.setAttribute("aria-label", "Previous event");

    const pagination = element("div", "feature-pagination");
    const dots = events.map((event, index) => {
      const dot = element("button", index === 0 ? "active" : "");
      dot.type = "button";
      dot.dataset.featureGoto = String(index);
      dot.setAttribute("aria-label", `Show ${event.title}`);
      dot.setAttribute("aria-pressed", String(index === 0));
      return dot;
    });
    dots.forEach((dot) => pagination.append(dot));
    pagination.append(element("small", "", `01 / ${String(events.length).padStart(2, "0")}`));

    const next = element("button", "feature-arrow", "→");
    next.type = "button";
    next.dataset.featureStep = "1";
    next.setAttribute("aria-label", "Next event");
    controls.replaceChildren(previous, pagination, next);

    let activeIndex = 0;
    const show = (nextIndex) => {
      activeIndex = (nextIndex + events.length) % events.length;
      document.querySelectorAll(".feature-slides [data-feature-slide]").forEach((slide, index) => {
        slide.classList.toggle("is-active", index === activeIndex);
        slide.setAttribute("aria-hidden", String(index !== activeIndex));
      });
      dots.forEach((dot, index) => {
        dot.classList.toggle("active", index === activeIndex);
        dot.setAttribute("aria-pressed", String(index === activeIndex));
      });
      pagination.querySelector("small").textContent =
        `${String(activeIndex + 1).padStart(2, "0")} / ${String(events.length).padStart(2, "0")}`;
    };
    previous.addEventListener("click", () => show(activeIndex - 1));
    next.addEventListener("click", () => show(activeIndex + 1));
    dots.forEach((dot, index) => dot.addEventListener("click", () => show(index)));
  }

  function renderHome(events) {
    const slides = document.querySelector(".feature-slides");
    if (slides) {
      slides.replaceChildren(...events.map(createFeatureSlide));
      renderFeatureControls(events);
    }

    const eventSlider = document.querySelector(".home-event-slider");
    if (!eventSlider) return;
    const cards = events.map((event, index) => {
      const card = element("article", "home-event-card");
      const imageLink = element("a", "home-event-image");
      imageLink.href = eventUrl(event);
      imageLink.append(createEventImage(event));
      imageLink.append(element("span", "", index === 0 ? "FEATURED EVENT" : `UPCOMING EVENT · ${String(index + 1).padStart(2, "0")}`));
      const copy = element("div");
      copy.append(element("p", "", event.tagline || "SANDRA'S HOUSE OF SIN"));
      copy.append(element("h3", "", event.title));
      const detailLink = element("a", "", "View event →");
      detailLink.href = eventUrl(event);
      copy.append(detailLink);
      card.append(imageLink, copy);
      return card;
    });
    eventSlider.replaceChildren(...cards);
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
      copy.append(summary);
      const actions = element("div", "event-actions");
      const detailsLink = element("a", "button button-gold", "View more");
      detailsLink.href = eventUrl(event);
      const bookLink = element("a", "button button-outline", "Book now");
      bookLink.href = eventUrl(event) + "#event-packages";
      actions.append(detailsLink, bookLink);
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
      const summary = hero.querySelector(".event-detail-overlay > p:not(.kicker)");
      if (summary) summary.textContent = event.summary;
    }

    const flow = document.querySelector(".flow-cards");
    if (flow && event.write_up) {
      const writeUp = element("div", "event-writeup");
      event.write_up.split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean)
        .forEach((part) => writeUp.append(element("p", "", part)));
      flow.replaceWith(writeUp);
    }

    const hotelList = document.querySelector(".includes-grid article:nth-child(2) ul");
    if (hotelList && event.hotel_name) {
      const hotelItem = hotelList.children[1];
      if (hotelItem) hotelItem.textContent = `Hotel accommodation: ${event.hotel_name}`;
    }

    if (hero && pagePackages) renderPackageCards(pagePackages, event, packages);
    if (!hero && pagePackages) renderPackageCards(pagePackages, event, packages);

    const partnerNote = document.querySelector(".partner-note");
    if (partnerNote && event.hotel_name) {
      partnerNote.textContent = `Hotel accommodation: ${event.hotel_name}`;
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
