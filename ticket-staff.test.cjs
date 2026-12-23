const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const QRCode = require("qrcode");
const decodeQr = require("./assets/jsqr.js");
const { createServer } = require("./server");

test("local QR scanner decodes a printed ticket token", () => {
  const token = "A".repeat(43);
  const qr = QRCode.create(token);
  const scale = 5;
  const quietZone = 4;
  const side = (qr.modules.size + quietZone * 2) * scale;
  const pixels = new Uint8ClampedArray(side * side * 4).fill(255);

  for (let row = 0; row < qr.modules.size; row += 1) {
    for (let column = 0; column < qr.modules.size; column += 1) {
      if (!qr.modules.get(row, column)) continue;
      const top = (row + quietZone) * scale;
      const left = (column + quietZone) * scale;
      for (let y = top; y < top + scale; y += 1) {
        for (let x = left; x < left + scale; x += 1) {
          const offset = (y * side + x) * 4;
          pixels[offset] = 0;
          pixels[offset + 1] = 0;
          pixels[offset + 2] = 0;
        }
      }
    }
  }

  const result = decodeQr(pixels, side, side, { inversionAttempts: "attemptBoth" });
  assert.ok(result);
  assert.equal(result.data, token);
});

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
  let failNextPaystackInitialization = false;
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
      if (url.pathname.endsWith("/rpc/event_ticket_reserve_option")) {
        const { p_ticket_token, p_buyer_email } = JSON.parse(options.body);
        const ticket = tickets.find((row) => row.ticket_token === p_ticket_token);
        const siblings = ticket && ticket.ticket_group_id
          ? tickets.filter((row) => row.ticket_group_id === ticket.ticket_group_id && row.id !== ticket.id)
          : [];
        if (!ticket || ticket.status !== "pending" || ticket.payment_method
          || siblings.some((row) => !["pending", "void"].includes(row.status) || row.payment_method)) {
          return Response.json([]);
        }
        siblings.forEach((row) => { row.status = "void"; });
        ticket.payment_method = "paystack";
        ticket.buyer_email = p_buyer_email;
        return Response.json([{ ...ticket }]);
      }
      if (url.pathname.endsWith("/rpc/event_ticket_release_option")) {
        const { p_ticket_token } = JSON.parse(options.body);
        const ticket = tickets.find((row) => row.ticket_token === p_ticket_token);
        if (!ticket || ticket.status !== "pending" || ticket.payment_method !== "paystack") {
          return Response.json([]);
        }
        ticket.payment_method = null;
        ticket.buyer_email = null;
        ticket.checkout_url = null;
        if (ticket.ticket_group_id) {
          tickets
            .filter((row) => row.ticket_group_id === ticket.ticket_group_id && row.status === "void")
            .forEach((row) => { row.status = "pending"; });
        }
        return Response.json([{ ...ticket }]);
      }
      if (url.pathname.endsWith("/rpc/event_ticket_confirm_sale")) {
        const {
          p_ticket_token,
          p_payment_method,
          p_payment_reference,
          p_buyer_email
        } = JSON.parse(options.body);
        const ticket = tickets.find((row) => row.ticket_token === p_ticket_token);
        const siblings = ticket && ticket.ticket_group_id
          ? tickets.filter((row) => row.ticket_group_id === ticket.ticket_group_id && row.id !== ticket.id)
          : [];
        if (!ticket || ticket.status !== "pending"
          || (p_payment_method === "cash" && ticket.payment_method)
          || (p_payment_method === "paystack"
            && (ticket.payment_method !== "paystack" || ticket.payment_reference !== p_payment_reference))
          || siblings.some((row) => ["paid", "used"].includes(row.status))) {
          return Response.json([]);
        }
        ticket.status = "paid";
        ticket.payment_method = p_payment_method;
        ticket.buyer_email = p_buyer_email || ticket.buyer_email;
        ticket.paid_at = new Date().toISOString();
        ticket.checkout_url = null;
        siblings.forEach((row) => { row.status = "void"; });
        return Response.json([{ ...ticket }]);
      }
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
      if (failNextPaystackInitialization) {
        failNextPaystackInitialization = false;
        return Response.json({ status: false }, { status: 500 });
      }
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
    const staffTicketPage = await fetch(`${origin}/staff-ticket.html`);
    const staffTicketPageHtml = await staffTicketPage.text();
    assert.equal(staffTicketPage.status, 200);
    assert.doesNotMatch(staffTicketPageHtml, /id="ticket-(?:qr|print)"/);
    assert.match(staffTicketPageHtml, /id="ticket-sale-code"/);
    assert.match(staffTicketPageHtml, /assets\/jsqr\.js\?v=/);
    assert.match(staffTicketPageHtml, /No reprint is needed/);
    const qrScannerScript = await fetch(`${origin}/assets/jsqr.js`);
    assert.equal(qrScannerScript.status, 200);
    assert.match(await qrScannerScript.text(), /webpackUniversalModuleDefinition/);
    const scannerController = await fetch(`${origin}/admin-tickets.js`);
    assert.equal(scannerController.status, 200);
    assert.match(await scannerController.text(), /window\.jsQR\(/);
    const staffPage = await fetch(`${origin}/ticket`);
    const staffPageHtml = await staffPage.text();
    assert.equal(staffPage.status, 200);
    assert.match(staffPageHtml, /staff-ticket\.js/);
    assert.match(staffPageHtml, /data-ticket-booking-redirect="true"/);
    const customerTicketPage = await fetch(`${origin}/ticket.html`);
    const customerTicketPageHtml = await customerTicketPage.text();
    assert.equal(customerTicketPage.status, 200);
    assert.doesNotMatch(customerTicketPageHtml, /id="ticket-(?:qr|print)"/);
    assert.match(customerTicketPageHtml, /original QR printed on your ticket/i);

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

    const generatedBatch = await request("/api/admin/tickets/event-qr", {
      event_slug: event.slug,
      quantity: 3
    }, adminCookie);
    const batch = await generatedBatch.json();
    assert.equal(generatedBatch.status, 200, JSON.stringify(batch));
    assert.equal(batch.event_slug, event.slug);
    assert.equal(batch.tickets.length, 3);
    assert.ok(batch.tickets.every((ticket) => ticket.options.length === 2));
    assert.ok(batch.tickets.flatMap((ticket) => ticket.options)
      .every((option) => /^data:image\/png;base64,/.test(option.qr_code)));
    assert.deepEqual(batch.tickets[0].options.map((option) => option.package_slug), ["standard", "premium"]);
    assert.equal(tickets.length, 6);
    assert.equal(new Set(tickets.map((ticket) => ticket.ticket_group_id)).size, 3);
    assert.ok(tickets.every((ticket) => ticket.status === "pending" && ticket.payment_method === null));

    tickets.push(...Array.from({ length: 1001 }, () => ({
      id: crypto.randomUUID(),
      event_id: event.id,
      package_id: item.id,
      ticket_group_id: null,
      status: "pending"
    })));
    const getAdmin = (path) => fetch(`${origin}${path}`, {
      headers: { Cookie: adminCookie }
    });
    const initialSummaryResponse = await getAdmin("/api/admin/tickets/summary");
    const initialSummary = await initialSummaryResponse.json();
    assert.equal(initialSummaryResponse.status, 200, JSON.stringify(initialSummary));
    assert.equal(initialSummary.total_sold, 0);
    assert.equal(initialSummary.total_unsold, 1004);
    assert.ok(ticketSummaryRanges.includes(1000), "summary must load beyond the first 1000 tickets");
    assert.deepEqual(initialSummary.rows.find((row) => row.package_id === items[1].id), {
      event_id: event.id,
      event_title: event.title,
      package_id: items[1].id,
      package_name: items[1].name,
      external_booking: false,
      sold: 0,
      unsold: 3
    });

    const unauthorized = await request("/api/tickets/staff/cash", {
      ticket_token: batch.tickets[0].options[0].ticket_code
    });
    assert.equal(unauthorized.status, 401);

    const staffLogin = await request("/api/tickets/staff/login", { code });
    const staffLoginBody = await staffLogin.json();
    assert.equal(staffLogin.status, 200, JSON.stringify(staffLoginBody));
    const staffCookie = staffLogin.headers.get("set-cookie").split(";")[0];
    const staffRequest = (path, body) => request(path, body, staffCookie);

    const unpaidScan = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: batch.tickets[0].options[0].ticket_code
    });
    assert.equal(unpaidScan.status, 409);

    const cashSale = await staffRequest("/api/tickets/staff/cash", {
      ticket_token: batch.tickets[0].options[0].ticket_code
    });
    const paidCashTicket = await cashSale.json();
    assert.equal(cashSale.status, 200, JSON.stringify(paidCashTicket));
    assert.equal(paidCashTicket.ticket_status, "paid");
    assert.equal(paidCashTicket.payment_method, "cash");
    assert.equal(paidCashTicket.qr_code, undefined);
    const standardTicket = batch.tickets[0].options[0];
    const premiumTicket = batch.tickets[0].options[1];
    assert.equal(paidCashTicket.ticket_code, standardTicket.ticket_code);
    assert.equal(tickets.find((ticket) => ticket.ticket_token === standardTicket.ticket_code).status, "paid");
    assert.equal(tickets.find((ticket) => ticket.ticket_token === premiumTicket.ticket_code).status, "void");
    const invalidatedPackageQr = await fetch(
      `${origin}/api/tickets/staff/ticket?token=${encodeURIComponent(premiumTicket.ticket_code)}`,
      { headers: { Cookie: staffCookie } }
    );
    assert.equal(invalidatedPackageQr.status, 409);
    const invalidatedCashSale = await staffRequest("/api/tickets/staff/cash", {
      ticket_token: premiumTicket.ticket_code
    });
    assert.equal(invalidatedCashSale.status, 409);
    const ticketStatus = await fetch(
      `${origin}/api/tickets/staff/ticket?token=${encodeURIComponent(standardTicket.ticket_code)}`,
      { headers: { Cookie: staffCookie } }
    );
    const ticketStatusBody = await ticketStatus.json();
    assert.equal(ticketStatus.status, 200);
    assert.equal(ticketStatusBody.status, "paid");
    assert.equal(ticketStatusBody.qr_code, undefined);

    const firstCheckin = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: standardTicket.ticket_code
    });
    assert.equal(firstCheckin.status, 200);
    assert.equal((await firstCheckin.json()).payment_method, "cash");
    const duplicateCheckin = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: standardTicket.ticket_code
    });
    assert.equal(duplicateCheckin.status, 409);

    const paystackInit = await staffRequest("/api/payments/initialize", {
      staff_sale: true,
      ticket_token: batch.tickets[1].options[1].ticket_code,
      email: "guest@example.com"
    });
    const checkout = await paystackInit.json();
    assert.equal(paystackInit.status, 200, JSON.stringify(checkout));
    assert.equal(initialized.amount, "8000000");
    const callbackUrl = new URL(initialized.callback_url);
    assert.equal(callbackUrl.pathname, "/ticket");
    assert.equal(callbackUrl.searchParams.get("sale"), "1");
    assert.equal(initialized.metadata.staff_sale, true);
    const premiumPaystackTicket = batch.tickets[1].options[1];
    const paystackTicketRow = tickets.find((ticket) => ticket.ticket_token === premiumPaystackTicket.ticket_code);
    const invalidatedStandardRow = tickets.find((ticket) => ticket.ticket_token === batch.tickets[1].options[0].ticket_code);
    assert.equal(callbackUrl.searchParams.get("ticket"), premiumPaystackTicket.ticket_code);
    assert.equal(paystackTicketRow.payment_reference, paymentReference);
    assert.equal(paystackTicketRow.status, "pending");
    assert.equal(paystackTicketRow.payment_method, "paystack");
    assert.equal(invalidatedStandardRow.status, "void");
    const pendingPaystackScan = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: premiumPaystackTicket.ticket_code
    });
    assert.equal(pendingPaystackScan.status, 409);

    const verify = await staffRequest("/api/payments/verify", { reference: paymentReference });
    const paidPaystackTicket = await verify.json();
    assert.equal(verify.status, 200, JSON.stringify(paidPaystackTicket));
    assert.equal(paidPaystackTicket.verified, true);
    assert.equal(paidPaystackTicket.ticket_status, "paid");
    assert.equal(paidPaystackTicket.payment_method, "paystack");
    assert.equal(paidPaystackTicket.qr_code, undefined);
    assert.equal(paidPaystackTicket.ticket_code, premiumPaystackTicket.ticket_code);
    assert.equal(paystackTicketRow.status, "paid");

    const failedCheckoutTicket = batch.tickets[2];
    failNextPaystackInitialization = true;
    const failedPaystackInit = await staffRequest("/api/payments/initialize", {
      staff_sale: true,
      ticket_token: failedCheckoutTicket.options[0].ticket_code,
      email: "retry@example.com"
    });
    assert.equal(failedPaystackInit.status, 502);
    const releasedGroup = tickets.filter((ticket) => ticket.ticket_group_id === failedCheckoutTicket.ticket_group_id);
    assert.ok(releasedGroup.every((ticket) => ticket.status === "pending" && ticket.payment_method === null));
    const retryBankTransferSale = await staffRequest("/api/tickets/staff/bank-transfer", {
      ticket_token: failedCheckoutTicket.options[1].ticket_code
    });
    const bankTransferTicket = await retryBankTransferSale.json();
    assert.equal(retryBankTransferSale.status, 200, JSON.stringify(bankTransferTicket));
    assert.equal(bankTransferTicket.payment_method, "bank_transfer");
    assert.equal(bankTransferTicket.qr_code, undefined);
    assert.equal(bankTransferTicket.ticket_code, failedCheckoutTicket.options[1].ticket_code);
    const bankTransferCheckin = await staffRequest("/api/tickets/staff/redeem", {
      ticket_token: failedCheckoutTicket.options[1].ticket_code
    });
    const checkedInBankTransferTicket = await bankTransferCheckin.json();
    assert.equal(bankTransferCheckin.status, 200, JSON.stringify(checkedInBankTransferTicket));
    assert.equal(checkedInBankTransferTicket.payment_method, "bank_transfer");

    const finalSummaryResponse = await getAdmin("/api/admin/tickets/summary");
    const finalSummary = await finalSummaryResponse.json();
    assert.equal(finalSummaryResponse.status, 200, JSON.stringify(finalSummary));
    assert.equal(finalSummary.total_sold, 3);
    assert.equal(finalSummary.total_unsold, 1001);
    assert.equal(finalSummary.rows.find((row) => row.package_id === item.id).sold, 1);
    assert.equal(finalSummary.rows.find((row) => row.package_id === items[1].id).sold, 2);
    assert.equal(finalSummary.rows.find((row) => row.package_id === items[1].id).unsold, 0);

    items[1].booking_url = "https://booking.example.test/night-with-sandra/premium";
    const ticketCountBeforePartnerBatch = tickets.length;
    const partnerBatchResponse = await request("/api/admin/tickets/event-qr", {
      event_slug: event.slug,
      quantity: 1
    }, adminCookie);
    const partnerBatch = await partnerBatchResponse.json();
    assert.equal(partnerBatchResponse.status, 200, JSON.stringify(partnerBatch));
    assert.equal(partnerBatch.tickets[0].options.length, 2);
    const partnerOption = partnerBatch.tickets[0].options.find((option) => option.package_name === "Premium");
    assert.equal(partnerOption.booking_url, items[1].booking_url);
    assert.match(partnerOption.qr_code, /^data:image\/png;base64,/);
    assert.equal(tickets.length, ticketCountBeforePartnerBatch + 1, "external packages should not create local ticket rows");

    const directPartnerPayment = await request("/api/payments/initialize", {
      event_slug: event.slug,
      package_slug: "premium",
      email: "guest@example.com"
    });
    assert.equal(directPartnerPayment.status, 409);

    const partnerRedirect = await fetch(
      `${origin}/ticket/booking?event=${event.slug}&package=premium`,
      { redirect: "manual" }
    );
    assert.equal(partnerRedirect.status, 302);
    assert.equal(partnerRedirect.headers.get("location"), items[1].booking_url);

    const summaryAfterPartnerBatchResponse = await getAdmin("/api/admin/tickets/summary");
    const summaryAfterPartnerBatch = await summaryAfterPartnerBatchResponse.json();
    assert.equal(summaryAfterPartnerBatchResponse.status, 200, JSON.stringify(summaryAfterPartnerBatch));
    assert.equal(summaryAfterPartnerBatch.rows.find((row) => row.package_id === items[1].id).external_booking, true);
    assert.equal(summaryAfterPartnerBatch.rows.find((row) => row.package_id === items[1].id).unsold, 0);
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
