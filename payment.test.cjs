const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createServer } = require("./server");

test("public Paystack checkout requires staff to scan the printed ticket QR", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY,
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY
  };
  let externalRequests = 0;
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-payment-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123",
    PAYSTACK_SECRET_KEY: "sk_test_fixture"
  });

  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    externalRequests += 1;
    throw new Error(`Unexpected external request: ${url.href}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(`${origin}/api/payments/initialize`, {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({
        event_slug: "night-with-sandra",
        package_slug: "standard",
        email: "guest@example.com"
      })
    });
    const result = await response.json();
    assert.equal(response.status, 409, JSON.stringify(result));
    assert.match(result.error, /QR printed on your ticket/);
    assert.equal(externalRequests, 0);

    const eventPage = await fetch(`${origin}/a-night-with-sandra.html`);
    const eventPageHtml = await eventPage.text();
    assert.equal(eventPage.status, 200);
    assert.doesNotMatch(eventPageHtml, /id="checkout-dialog"|data-book-package/);
    assert.match(eventPageHtml, /Payment instructions/);

    const ticketPage = await fetch(`${origin}/ticket.html`);
    const ticketPageHtml = await ticketPage.text();
    assert.equal(ticketPage.status, 200);
    assert.doesNotMatch(ticketPageHtml, /id="ticket-(?:qr|print)"/);
    assert.match(ticketPageHtml, /original QR printed on your ticket/i);

    const bookingPage = await fetch(`${origin}/booking.html`);
    const bookingPageHtml = await bookingPage.text();
    assert.equal(bookingPage.status, 200);
    assert.doesNotMatch(bookingPageHtml, /id="booking-form"|id="pay-button"/);
    assert.match(bookingPageHtml, /No replacement QR is generated or printed/);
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
