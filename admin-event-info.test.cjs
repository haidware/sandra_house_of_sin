const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("admin event updates save editable information cards", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY
  };
  const eventId = "649b3446-d1e2-4467-90de-05553c0a184f";
  const infoCards = [
    { title: "Guest guidelines", items: ["Be respectful", "Adults 18+ only"] },
    { title: "Arrival information", items: ["Entry is included", "Location: {location}"] },
    { title: "Programme", items: ["Doors open at 8 PM"] }
  ];
  let savedEvent;
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-admin-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123"
  });

  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname === "supabase.test") {
      if (url.pathname.endsWith("/events") && options.method === "POST") {
        savedEvent = { id: eventId, ...JSON.parse(options.body) };
        return Response.json([savedEvent]);
      }
      if (url.pathname.endsWith("/event_packages")) return Response.json([]);
      throw new Error(`Unexpected Supabase request: ${url.pathname}`);
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${origin}/api/admin/login`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ username: "admin", password: "a-long-test-password-123" })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get("set-cookie").split(";")[0];
    const event = {
      title: "Test Event",
      slug: "test-event",
      tagline: "",
      event_date: null,
      summary: "Test event summary",
      write_up: "",
      info_cards: infoCards,
      hotel_name: "",
      location: "",
      hotel_booking_url: "",
      image_url: "",
      image_path: "",
      is_featured: false,
      is_published: true,
      sort_order: 1
    };
    const saveEvent = (cards) => fetch(`${origin}/api/admin/events`, {
      method: "POST",
      headers: { Origin: origin, Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({ event: { ...event, info_cards: cards }, packages: [] })
    });

    const saved = await saveEvent(infoCards);
    const savedResult = await saved.json();
    assert.equal(saved.status, 200, JSON.stringify(savedResult));
    assert.deepEqual(savedEvent.info_cards, infoCards);
    assert.deepEqual(savedResult.event.info_cards, infoCards);

    const invalid = await saveEvent(infoCards.slice(0, 2));
    assert.equal(invalid.status, 400);
    assert.match((await invalid.json()).error, /all three event information cards/);
  } finally {
    global.fetch = realFetch;
    for (const [key, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});
