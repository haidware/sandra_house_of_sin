const staffLoginForm = document.querySelector("#staff-login-form");
const staffWorkspace = document.querySelector("#staff-workspace");
const staffStatus = document.querySelector("#staff-status");
const staffSignOut = document.querySelector("#sign-out");
const ticketLookupForm = document.querySelector("#ticket-lookup-form");
const ticketLookupInput = document.querySelector("#ticket-lookup-input");
const ticketSalePanel = document.querySelector("#ticket-sale-panel");
const ticketSaleState = document.querySelector("#ticket-sale-state");
const ticketSaleControls = document.querySelector("#ticket-sale-controls");
const ticketCashButton = document.querySelector("#cash-sale");
const ticketBankTransferButton = document.querySelector("#bank-transfer-sale");
const ticketPaystackForm = document.querySelector("#ticket-paystack-form");
const ticketContinuePayment = document.querySelector("#ticket-continue-payment");
const ticketDetails = document.querySelector("#ticket-details");
const ticketRetryButton = document.querySelector("#ticket-retry");
let activeTicketToken = "";

async function ticketRequest(url, options = {}) {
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

function getTicketToken(value) {
  const content = String(value || "").trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(content)) return content;
  try {
    const url = new URL(content);
    const token = url.searchParams.get("ticket") || url.searchParams.get("token");
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ? token : "";
  } catch {
    return "";
  }
}

function setStaffStatus(message, isError = false) {
  staffStatus.textContent = message;
  staffStatus.classList.toggle("is-error", isError);
}

function renderTicket(ticket) {
  const status = ticket.ticket_status || ticket.status;
  const paymentMethod = ticket.payment_method;
  const methodLabel = {
    cash: "Cash",
    bank_transfer: "Bank transfer",
    paystack: "Paystack"
  }[paymentMethod] || "Not recorded";
  activeTicketToken = ticket.ticket_code || activeTicketToken;
  ticketSalePanel.hidden = false;
  document.querySelector("#ticket-event").textContent = ticket.event_title || "";
  document.querySelector("#ticket-package").textContent = ticket.package_name || "";
  document.querySelector("#ticket-price").textContent =
    `₦${Number(ticket.amount).toLocaleString("en-NG")}`;

  ticketSaleControls.hidden = status !== "pending" || Boolean(paymentMethod);
  ticketContinuePayment.hidden = !(status === "pending" && ticket.checkout_url);
  if (ticket.checkout_url) ticketContinuePayment.href = ticket.checkout_url;

  if (status === "paid") {
    ticketSaleState.textContent = `Payment confirmed by ${methodLabel}. This ticket is valid for one entry.`;
  } else if (status === "used") {
    ticketSaleState.textContent = "This ticket has already been checked in. Do not admit again.";
  } else if (paymentMethod === "paystack") {
    ticketSaleState.textContent = "Paystack checkout has started. This ticket is not valid until Paystack confirms payment.";
  } else {
    ticketSaleState.textContent = "This ticket is unpaid. Confirm cash or bank transfer received, or complete Paystack, before admitting the guest.";
  }

  ticketDetails.hidden = status !== "paid";
  document.querySelector("#ticket-result-event").textContent = ticket.event_title || "";
  document.querySelector("#ticket-result-package").textContent = ticket.package_name || "";
  document.querySelector("#ticket-result-price").textContent =
    `₦${Number(ticket.amount).toLocaleString("en-NG")}`;
  document.querySelector("#ticket-result-method").textContent = `Payment method: ${methodLabel}`;
  const qr = document.querySelector("#ticket-qr");
  if (ticket.qr_code) {
    qr.src = ticket.qr_code;
    qr.hidden = false;
  } else {
    qr.removeAttribute("src");
    qr.hidden = true;
  }
  document.querySelector("#ticket-code").textContent = ticket.ticket_code
    ? `Ticket code: ${ticket.ticket_code}`
    : "";
  ticketRetryButton.hidden = true;
}

async function loadTicket(value) {
  const ticketToken = getTicketToken(value);
  if (!ticketToken) throw new Error("Enter or scan a valid ticket QR code.");
  const ticket = await ticketRequest(
    `/api/tickets/staff/ticket?token=${encodeURIComponent(ticketToken)}`
  );
  activeTicketToken = ticketToken;
  ticketLookupInput.value = "";
  const url = new URL(window.location.href);
  url.searchParams.set("ticket", ticketToken);
  url.searchParams.delete("sale");
  url.searchParams.delete("reference");
  window.history.replaceState(null, "", `${url.pathname}${url.search}`);
  renderTicket(ticket);
}

async function verifyPaystackPayment() {
  const url = new URL(window.location.href);
  const reference = url.searchParams.get("reference") || "";
  if (!reference) {
    setStaffStatus("No Paystack payment reference was returned.", true);
    return;
  }
  setStaffStatus("Waiting for Paystack to verify payment…");
  try {
    const ticket = await ticketRequest("/api/payments/verify", {
      method: "POST",
      body: { reference }
    });
    if (!ticket.verified) {
      const ticketToken = url.searchParams.get("ticket");
      if (ticketToken) {
        const currentTicket = await ticketRequest(
          `/api/tickets/staff/ticket?token=${encodeURIComponent(ticketToken)}`
        );
        renderTicket(currentTicket);
      }
      setStaffStatus("Payment is not confirmed yet. The printed ticket remains invalid.");
      ticketRetryButton.hidden = false;
      return;
    }
    renderTicket(ticket);
    setStaffStatus("Paystack confirmed payment. The ticket is valid for one entry.");
  } catch (error) {
    setStaffStatus(`Could not verify payment: ${error.message}`, true);
    ticketRetryButton.hidden = false;
  }
}

async function showStaffWorkspace() {
  staffLoginForm.hidden = true;
  staffWorkspace.hidden = false;
  staffSignOut.hidden = false;
  const url = new URL(window.location.href);
  const reference = url.searchParams.get("reference");
  if (url.searchParams.get("sale") === "1" && reference) {
    await verifyPaystackPayment();
    return;
  }
  const ticketToken = url.searchParams.get("ticket");
  if (ticketToken) {
    try {
      await loadTicket(ticketToken);
    } catch (error) {
      setStaffStatus(error.message, true);
    }
  }
}

staffLoginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const code = new FormData(staffLoginForm).get("code");
  try {
    await ticketRequest("/api/tickets/staff/login", {
      method: "POST",
      body: { code: String(code || "") }
    });
    staffLoginForm.reset();
    setStaffStatus("Signed in. Scan a printed ticket QR to record its sale or check-in.");
    await showStaffWorkspace();
  } catch (error) {
    setStaffStatus(`Could not sign in: ${error.message}`, true);
  }
});

ticketLookupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await loadTicket(ticketLookupInput.value);
    setStaffStatus("");
  } catch (error) {
    setStaffStatus(error.message, true);
  }
});

async function confirmManualTicketPayment(paymentMethod, button) {
  if (!activeTicketToken) {
    setStaffStatus("Load the printed ticket QR before confirming payment.", true);
    return;
  }
  button.disabled = true;
  try {
    const ticket = await ticketRequest(`/api/tickets/staff/${paymentMethod === "cash" ? "cash" : "bank-transfer"}`, {
      method: "POST",
      body: { ticket_token: activeTicketToken }
    });
    renderTicket(ticket);
    setStaffStatus(`${paymentMethod === "cash" ? "Cash" : "Bank transfer"} confirmed. This ticket is now valid for one entry.`);
  } catch (error) {
    setStaffStatus(`Could not confirm ${paymentMethod === "cash" ? "cash" : "bank transfer"}: ${error.message}`, true);
  } finally {
    button.disabled = false;
  }
}

ticketCashButton.addEventListener("click", () => confirmManualTicketPayment("cash", ticketCashButton));
ticketBankTransferButton.addEventListener("click", () => confirmManualTicketPayment("bank_transfer", ticketBankTransferButton));

ticketPaystackForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!activeTicketToken) {
    setStaffStatus("Load the printed ticket QR before starting Paystack.", true);
    return;
  }
  const email = String(new FormData(ticketPaystackForm).get("email") || "").trim();
  const button = ticketPaystackForm.querySelector("button");
  button.disabled = true;
  setStaffStatus("Connecting to Paystack…");
  try {
    const checkout = await ticketRequest("/api/payments/initialize", {
      method: "POST",
      body: {
        staff_sale: true,
        ticket_token: activeTicketToken,
        email
      }
    });
    window.location.assign(checkout.authorization_url);
  } catch (error) {
    setStaffStatus(`Could not start Paystack checkout: ${error.message}`, true);
    button.disabled = false;
  }
});

ticketRetryButton.addEventListener("click", verifyPaystackPayment);
document.querySelector("#ticket-print").addEventListener("click", () => window.print());

staffSignOut.addEventListener("click", async () => {
  try {
    await ticketRequest("/api/tickets/staff/logout", {
      method: "POST",
      body: {}
    });
    staffWorkspace.hidden = true;
    staffSignOut.hidden = true;
    staffLoginForm.hidden = false;
    ticketSalePanel.hidden = true;
    ticketDetails.hidden = true;
    activeTicketToken = "";
    setStaffStatus("You have signed out.");
  } catch (error) {
    setStaffStatus(`Could not sign out: ${error.message}`, true);
  }
});

async function initializeStaffPage() {
  try {
    const session = await ticketRequest("/api/tickets/staff/session");
    if (session.authenticated) {
      setStaffStatus("Staff access verified.");
      await showStaffWorkspace();
    } else {
      const url = new URL(window.location.href);
      setStaffStatus(url.searchParams.has("ticket")
        ? "Sign in with the staff code to load this printed ticket."
        : "Enter the shared staff code to sell or validate tickets.");
    }
  } catch (error) {
    setStaffStatus(`Could not check staff access: ${error.message}`, true);
  }
}

initializeStaffPage();
