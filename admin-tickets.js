const ticketCamera = document.querySelector("#ticket-camera");
const ticketScanResult = document.querySelector("#ticket-scan-result");
const startTicketCamera = document.querySelector("#start-ticket-camera");
const stopTicketCamera = document.querySelector("#stop-ticket-camera");
const ticketCodeForm = document.querySelector("#ticket-code-form");
const ticketCodeInput = document.querySelector("#ticket-code-input");
const ticketRedeemApi = document.body.dataset.ticketRedeemApi || "/api/admin/tickets/redeem";
let cameraStream = null;
let cameraDetector = null;
let cameraFrame = 0;
let cameraActive = false;
let scanPending = false;

function showTicketScanResult(message, isError = false) {
  ticketScanResult.textContent = message;
  ticketScanResult.classList.toggle("is-error", isError);
  ticketScanResult.classList.toggle("is-success", !isError && message.startsWith("Checked in:"));
}

function extractTicketToken(value) {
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

async function redeemTicket(value) {
  const ticketToken = extractTicketToken(value);
  if (!ticketToken) {
    showTicketScanResult("That QR code is not a Sandra's House of Sin ticket.", true);
    return;
  }

  startTicketCamera.disabled = true;
  try {
    const response = await fetch(ticketRedeemApi, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ ticket_token: ticketToken })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Could not check in this ticket.");
    const paymentMethodLabel = {
      cash: "cash",
      bank_transfer: "bank transfer",
      paystack: "Paystack"
    }[result.payment_method] || "unknown method";
    showTicketScanResult(
      `Checked in: ${result.event_title} · ${result.package_name} · ₦${Number(result.amount).toLocaleString("en-NG")} · Paid by ${paymentMethodLabel}`
    );
    ticketCodeInput.value = "";
  } catch (error) {
    showTicketScanResult(error.message, true);
  } finally {
    startTicketCamera.disabled = false;
  }
}

function stopCamera() {
  cameraActive = false;
  if (cameraFrame) cancelAnimationFrame(cameraFrame);
  cameraFrame = 0;
  if (cameraStream) cameraStream.getTracks().forEach((track) => track.stop());
  cameraStream = null;
  ticketCamera.srcObject = null;
  ticketCamera.hidden = true;
  stopTicketCamera.hidden = true;
  startTicketCamera.hidden = false;
  scanPending = false;
}

async function scanCameraFrame() {
  if (!cameraActive) return;
  if (!scanPending && ticketCamera.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    scanPending = true;
    try {
      const detections = await cameraDetector.detect(ticketCamera);
      if (detections.length) {
        stopCamera();
        await redeemTicket(detections[0].rawValue);
        return;
      }
    } catch (error) {
      stopCamera();
      showTicketScanResult(`Could not scan this camera: ${error.message}`, true);
      return;
    } finally {
      scanPending = false;
    }
  }
  cameraFrame = requestAnimationFrame(scanCameraFrame);
}

startTicketCamera.addEventListener("click", async () => {
  if (!("BarcodeDetector" in window)) {
    showTicketScanResult("QR camera scanning is not supported in this browser. Use a QR scanner or enter the ticket code manually.", true);
    return;
  }
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showTicketScanResult("Camera access requires HTTPS and browser permission. Enter the ticket code manually if needed.", true);
    return;
  }

  startTicketCamera.disabled = true;
  showTicketScanResult("Requesting camera access…");
  try {
    cameraDetector = new BarcodeDetector({ formats: ["qr_code"] });
    cameraStream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } }
    });
    ticketCamera.srcObject = cameraStream;
    ticketCamera.hidden = false;
    await ticketCamera.play();
    cameraActive = true;
    startTicketCamera.hidden = true;
    stopTicketCamera.hidden = false;
    showTicketScanResult("Camera ready. Hold the ticket QR code in view.");
    cameraFrame = requestAnimationFrame(scanCameraFrame);
  } catch (error) {
    stopCamera();
    showTicketScanResult(`Could not start the camera: ${error.message}`, true);
  } finally {
    startTicketCamera.disabled = false;
  }
});

stopTicketCamera.addEventListener("click", () => {
  stopCamera();
  showTicketScanResult("Camera stopped. You can scan again or enter a ticket code.");
});

document.querySelector("#sign-out").addEventListener("click", stopCamera);

ticketCodeForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  await redeemTicket(ticketCodeInput.value);
});

document.querySelectorAll("[data-admin-tab]").forEach((tab) => {
  tab.addEventListener("click", () => {
    if (tab.dataset.adminTab !== "tickets" && cameraActive) stopCamera();
  });
});
