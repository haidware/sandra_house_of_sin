const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { createServer } = require("./server");

test("staff ticket batches require payment before one-time entry", async () => {
  const realFetch = global.fetch;
  const env = {
    VITE_SUPABASE_URL: process.env.VITE_SUPABASE_URL,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPER_USER_NAME: process.env.SUPER_USER_NAME,
    SUPER_USER_PASS_KEY: process.env.SUPER_USER_PASS_KEY,
    PAYSTACK_SECRET_KEY: process.env.PAYSTACK_SECRET_KEY
  };
  const event = {
    id: "649b3446-d1e2-4467-90de-05553c0a184f",
    slug: "night-with-sandra",
    title: "Night With Sandra",
    is_published: true
  };
  const item = {
    id: "d7e9b937-d17b-485b-af72-f771d9a60d04",
    event_id: event.id,
    slug: "standard",
    name: "Standard",
    price: 60000,
    is_active: true
  };
  const items = [
    item,
    {
      id: "0201b662-0df3-4368-a3a1-2be15930ac17",
      event_id: event.id,
      slug: "premium",
      name: "Premium",
      price: 80000,
      is_active: true
    }
  ];
  const settings = { id: 1, staff_access_code_hash: null, updated_at: null };
  const tickets = [];
  const ticketSummaryRanges = [];
  let initialized = null;
  let paymentReference = "";
  Object.assign(process.env, {
    VITE_SUPABASE_URL: "https://supabase.test",
    SUPABASE_SERVICE_ROLE_KEY: "service-role-key-for-ticket-test",
    SUPER_USER_NAME: "admin",
    SUPER_USER_PASS_KEY: "a-long-test-password-123",
    PAYSTACK_SECRET_KEY: "sk_test_fixture"
  });

  global.fetch = async (input, options = {}) => {
    const url = new URL(input);
    if (url.hostname === "127.0.0.1") return realFetch(input, options);
    if (url.hostname === "supabase.test") {
      const query = new URLSearchParams(url.search);
      if (url.pathname.endsWith("/event_ticket_settings")) {
        if (options.method === "PATCH") {
          Object.assign(settings, JSON.parse(options.body));
          return Response.json([{ ...settings }]);
        }
        return Response.json([settings]);
      }
      if (url.pathname.endsWith("/events")) {
        const byId = query.get("id");
        const bySlug = query.get("slug");
        const matches = (!byId || byId === `eq.${event.id}`)
          && (!bySlug || bySlug === `eq.${event.slug}`)
          && (!query.get("is_published") || query.get("is_published") === "eq.true");
        return Response.json(matches ? [event] : []);
      }
      if (url.pathname.endsWith("/event_packages")) {
        const matches = items.filter((candidate) =>
          (!query.get("id") || query.get("id") === `eq.${candidate.id}`)
          && (!query.get("event_id") || query.get("event_id") === `eq.${event.id}`)
          && (!query.get("slug") || query.get("slug") === `eq.${candidate.slug}`)
          && (!query.get("is_active") || query.get("is_active") === "eq.true"));
        return Response.json(matches);
      }
      if (url.pathname.endsWith("/event_tickets")) {
        if (options.method === "POST") {
          const inputRows = JSON.parse(options.body);
          const rows = Array.isArray(inputRows) ? inputRows : [inputRows];
          const saved = rows.map((row) => ({ id: crypto.randomUUID(), ...row }));
          tickets.push(...saved);
          return Response.json(saved);
        }
        const matches = (ticket) => {
          const conditions = [
            ["ticket_token", "ticket_token"],
            ["payment_reference", "payment_reference"],
            ["id", "id"],
            ["event_id", "event_id"]
          ];
          for (const [parameter, key] of conditions) {
            const value = query.get(parameter);
            if (value && value !== `eq.${ticket[key]}`) return false;
          }
          const status = query.get("status");
          if (status && status !== `eq.${ticket.status}`) return false;
          const paymentMethod = query.get("payment_method");
          if (paymentMethod === "is.null" && ticket.payment_method !== null) return false;
          return true;
        };
        if (options.method === "PATCH") {
          const updates = JSON.parse(options.body);
          const changed = tickets.filter(matches);
          changed.forEach((ticket) => Object.assign(ticket, updates));
          return Response.json(changed.map(({ id }) => ({ id })));
        }
        const matchingTickets = tickets.filter(matches);
        const range = options.headers && options.headers.Range;
        if (range) {
          const [start, end] = range.split("-").map(Number);
          ticketSummaryRanges.push(start);
          const page = matchingTickets.slice(start, end + 1);
          const contentRange = matchingTickets.length
            ? `${start}-${Math.min(end, matchingTickets.length - 1)}/${matchingTickets.length}`
            : "*/0";
          return new Response(JSON.stringify(page), {
            status: 206,
            headers: { "Content-Range": contentRange }
          });
        }
        return Response.json(matchingTickets);
      }
      throw new Error(`Unexpected Supabase request: ${url.pathname}`);
    }
    if (url.hostname === "api.paystack.co" && url.pathname === "/transaction/initialize") {
      initialized = JSON.parse(options.body);
      paymentReference = "staff-ref-1";
      return Response.json({
        status: true,
        data: {
          reference: paymentReference,
          authorization_url: "https://checkout.paystack.com/staff-test"
        }
      });
    }
    if (url.hostname === "api.paystack.co"
      && url.pathname === `/transaction/verify/${paymentReference}`) {
      return Response.json({
        status: true,
        data: {
          reference: paymentReference,
          status: "success",
          currency: "NGN",
          amount: Number(initialized.amount),
          metadata: initialized.metadata
        }
      });
    }
    throw new Error(`Unexpected request: ${url.href}`);
  };

  const server = createServer();
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const staffPage = await fetch(`${origin}/ticket`);
    const staffPageHtml = await staffPage.text();
    assert.equal(staffPage.status, 200);
    assert.match(staffPageHtml, /staff-ticket\.js/);
    const customerTicketPage = await fetch(`${origin}/ticket.html`);
    assert.equal(customerTicketPage.status, 200);

    const request = (path, body, cookie = "") => fetch(`${origin}${path}`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
        ...(cookie ? { Cookie: cookie } : {})
      },
      body: JSON.stringify(body)
    });

    const adminLogin = await request("/api/admin/login", {
      username: "admin",
      password: "a-long-test-password-123"
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = adminLogin.headers.get("set-cookie").split(";")[0];

    const generatedCode = await request("/api/admin/tickets/staff-code", {}, adminCookie);
    const generatedCodeBody = await generatedCode.json();
    assert.equal(generatedCode.status, 200, JSON.stringify(generatedCodeBody));
    const code = generatedCodeBody.code;
    assert.match(code, /^[0-9A-F]{6}-[0-9A-F]{6}-[0-9A-F]{6}$/);

    const generatedBatch = await request("/api/admin/tickets/package-qr", {
      event_slug: event.slug,
      package_slug: item.slug,
      quantity: 2
    }, adminCookie);
    const batch = await generatedBatch.json();
    assert.equal(generatedBatch.status, 200, JSON.stringify(batch));
    assert.equal(batch.tickets.length, 2);
    assert.ok(batch.tickets.every((ticket) => /^data:image\/png;base64,/.test(ticket.qr_code)));
    assert.ok(tickets.every((ticket) => ticket.status === "pending" && ticket.payment_method === null));

    tickets.push(...Array.from({ length: 1001 }, () => ({
      id: crypto.randomUUID(),
      event_id: event.id,
      package_id: item.id,
      status: "pending"
    })));
    const getAdmin = (path) => fetch(`${origin}${path}`, {
      headers: { Cookie: adminCookie }
    });
    const initialSummaryResponse = await getAdmin("/api/admin/tickets/summary");
    const initialSummary = await initialSummaryResponse.json();
    assert.equal(initialSummaryResponse.status, 200, JSON.stringify(initialSummary));
    assert.equal(initialSummary.total_sold, 0);
    assert.equal(initialSummary.total_unsold, 1003);
    assert.ok(ticketSummaryRanges.includes(1000), "summary must load beyond the first 1000 tickets");
    assert.deepEqual(initialSummary.rows.find((row) => row.package_id === items[1].id), {
      event_id: event.id,
      event_title: event.title,
      package_id: items[1].id,
      package_name: items[1].name,
      sold: 0,
      unsold: 0
    });

    const unauthorized = await request("/api/tickets/staff/cash", {
      ticket_token: batch.tickets[0].ticket_code
    });
    assert.equal(unauthorized.status, 401);

    const staffLogin = await request("/api/tickets/staff/login", { code });
    const staffLoginBody = await staffLogin.json();
    assert.equal(staffLogin.status, 200, JSON.stringify(staffLoginBody));
    const staffCookie = staffLogin.headers.get("set-cookie").split(";")[0];
    const staffRequest = (path, body) => request(path, body, staffCookie);

    const unpaidScan = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: batch.tickets[0].ticket_code
    });
    assert.equal(unpaidScan.status, 409);

    const cashSale = await staffRequest("/api/tickets/staff/cash", {
      ticket_token: batch.tickets[0].ticket_code
    });
    const paidCashTicket = await cashSale.json();
    assert.equal(cashSale.status, 200, JSON.stringify(paidCashTicket));
    assert.equal(paidCashTicket.ticket_status, "paid");
    assert.equal(paidCashTicket.payment_method, "cash");
    assert.equal(tickets[0].status, "paid");
    const ticketStatus = await fetch(
      `${origin}/api/tickets/staff/ticket?token=${encodeURIComponent(batch.tickets[0].ticket_code)}`,
      { headers: { Cookie: staffCookie } }
    );
    const ticketStatusBody = await ticketStatus.json();
    assert.equal(ticketStatus.status, 200);
    assert.equal(ticketStatusBody.status, "paid");
    assert.match(ticketStatusBody.qr_code, /^data:image\/png;base64,/);

    const firstCheckin = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: batch.tickets[0].ticket_code
    });
    assert.equal(firstCheckin.status, 200);
    assert.equal((await firstCheckin.json()).payment_method, "cash");
    const duplicateCheckin = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: batch.tickets[0].ticket_code
    });
    assert.equal(duplicateCheckin.status, 409);

    const paystackInit = await staffRequest("/api/payments/initialize", {
      staff_sale: true,
      ticket_token: batch.tickets[1].ticket_code,
      email: "guest@example.com"
    });
    const checkout = await paystackInit.json();
    assert.equal(paystackInit.status, 200, JSON.stringify(checkout));
    assert.equal(initialized.amount, "6000000");
    const callbackUrl = new URL(initialized.callback_url);
    assert.equal(callbackUrl.pathname, "/ticket");
    assert.equal(callbackUrl.searchParams.get("sale"), "1");
    assert.equal(callbackUrl.searchParams.get("ticket"), batch.tickets[1].ticket_code);
    assert.equal(tickets[1].payment_reference, paymentReference);
    assert.equal(tickets[1].status, "pending");
    assert.equal(tickets[1].payment_method, "paystack");
    const pendingPaystackScan = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: batch.tickets[1].ticket_code
    });
    assert.equal(pendingPaystackScan.status, 409);

    const verify = await staffRequest("/api/payments/verify", { reference: paymentReference });
    const paidPaystackTicket = await verify.json();
    assert.equal(verify.status, 200, JSON.stringify(paidPaystackTicket));
    assert.equal(paidPaystackTicket.verified, true);
    assert.equal(paidPaystackTicket.ticket_status, "paid");
    assert.equal(paidPaystackTicket.payment_method, "paystack");
    assert.equal(tickets[1].status, "paid");

    const finalSummaryResponse = await getAdmin("/api/admin/tickets/summary");
    const finalSummary = await finalSummaryResponse.json();
    assert.equal(finalSummaryResponse.status, 200, JSON.stringify(finalSummary));
    assert.equal(finalSummary.total_sold, 2);
    assert.equal(finalSummary.total_unsold, 1001);
    assert.equal(finalSummary.rows.find((row) => row.package_id === item.id).sold, 2);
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
