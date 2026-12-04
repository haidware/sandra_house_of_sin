const ticketHeading = document.querySelector("#ticket-heading");
const ticketStatus = document.querySelector("#ticket-status");
const ticketDetails = document.querySelector("#ticket-details");
const ticketQr = document.querySelector("#ticket-qr");
const ticketCode = document.querySelector("#ticket-code");
const ticketRetry = document.querySelector("#ticket-retry");
const ticketPrint = document.querySelector("#ticket-print");
let paymentReference = new URLSearchParams(window.location.search).get("reference")
  || new URLSearchParams(window.location.search).get("trxref");

async function verifyPayment() {
  if (!paymentReference) {
    ticketHeading.textContent = "Payment not confirmed";
    ticketStatus.textContent = "No Paystack payment reference was returned. If you completed payment, contact us for help.";
    return;
  }

  ticketRetry.hidden = true;
  ticketStatus.textContent = "Please wait while Paystack confirms your payment.";
  try {
    const response = await fetch("/api/payments/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reference: paymentReference })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not verify this payment.");
    if (!result.verified) {
      ticketHeading.textContent = "Payment not confirmed yet";
      ticketStatus.textContent = "Paystack has not confirmed this payment. You can check again in a moment.";
      ticketRetry.hidden = false;
      return;
    }

    ticketDetails.hidden = false;
    document.querySelector("#ticket-event").textContent = result.event_title;
    document.querySelector("#ticket-package").textContent = `${result.package_name} package`;
    document.querySelector("#ticket-price").textContent =
      `Paid ₦${Number(result.amount).toLocaleString("en-NG")}`;
    ticketCode.textContent = `Ticket code: ${result.ticket_code}`;
    ticketHeading.textContent = result.ticket_status === "used"
      ? "Ticket already scanned"
      : "Your payment is confirmed";
    if (result.ticket_status === "used") {
      ticketStatus.textContent = "This ticket has already been checked in.";
      return;
    }

    ticketStatus.textContent = "Your single-use event ticket is ready.";
    ticketQr.src = result.qr_code;
    ticketQr.hidden = false;
    document.querySelector("#ticket-scan-note").hidden = false;
    ticketPrint.hidden = false;
  } catch (error) {
    ticketHeading.textContent = "Could not verify payment";
    ticketStatus.textContent = error.message;
    ticketRetry.hidden = false;
  }
}

ticketRetry.addEventListener("click", verifyPayment);
ticketPrint.addEventListener("click", () => window.print());
verifyPayment();
