const ticketCamera = document.querySelector("#ticket-camera");
const ticketScanResult = document.querySelector("#ticket-scan-result");
const startTicketCamera = document.querySelector("#start-ticket-camera");
const stopTicketCamera = document.querySelector("#stop-ticket-camera");
const ticketCodeForm = document.querySelector("#ticket-code-form");
const ticketCodeInput = document.querySelector("#ticket-code-input");
const ticketRedeemApi = document.body.dataset.ticketRedeemApi || "/api/admin/tickets/redeem";
const allowPartnerBookingRedirect = document.body.dataset.ticketBookingRedirect === "true";
let cameraStream = null;
let cameraDetector = null;
let cameraCanvas = null;
let cameraCanvasContext = null;
let cameraFrame = 0;
let cameraActive = false;
let scanPending = false;
let lastCameraScanAt = 0;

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

function extractPartnerBookingRedirect(value) {
  if (!allowPartnerBookingRedirect) return "";
  try {
    const url = new URL(String(value || "").trim());
    const eventSlug = url.searchParams.get("event") || "";
    const packageSlug = url.searchParams.get("package") || "";
    if (url.origin !== window.location.origin || url.pathname !== "/ticket/booking"
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(eventSlug)
      || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(packageSlug)) {
      return "";
    }
    return url.href;
  } catch {
    return "";
  }
}

async function redeemTicket(value) {
  const bookingRedirect = extractPartnerBookingRedirect(value);
  if (bookingRedirect) {
    window.location.assign(bookingRedirect);
    return;
  }
  const ticketToken = extractTicketToken(value);
  if (!ticketToken) {
    showTicketScanResult("That QR code is not a House of Sin ticket or partner booking link.", true);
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
  if (!scanPending
    && Date.now() - lastCameraScanAt >= 150
    && ticketCamera.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
    scanPending = true;
    lastCameraScanAt = Date.now();
    try {
      let rawValue = "";
      if (cameraDetector) {
        const detections = await cameraDetector.detect(ticketCamera);
        rawValue = detections.length ? detections[0].rawValue : "";
      } else {
        const videoWidth = ticketCamera.videoWidth;
        const videoHeight = ticketCamera.videoHeight;
        if (videoWidth && videoHeight) {
          if (!cameraCanvas) {
            cameraCanvas = document.createElement("canvas");
            cameraCanvasContext = cameraCanvas.getContext("2d", { willReadFrequently: true });
          }
          if (!cameraCanvasContext) throw new Error("Could not prepare the camera image for scanning.");
          const scale = Math.min(1, 640 / videoWidth);
          cameraCanvas.width = Math.round(videoWidth * scale);
          cameraCanvas.height = Math.round(videoHeight * scale);
          cameraCanvasContext.drawImage(
            ticketCamera,
            0,
            0,
            cameraCanvas.width,
            cameraCanvas.height
          );
          const imageData = cameraCanvasContext.getImageData(
            0,
            0,
            cameraCanvas.width,
            cameraCanvas.height
          );
          const result = window.jsQR(
            imageData.data,
            imageData.width,
            imageData.height,
            { inversionAttempts: "attemptBoth" }
          );
          rawValue = result ? result.data : "";
        }
      }
      if (rawValue) {
        stopCamera();
        await redeemTicket(rawValue);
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
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showTicketScanResult("Camera access requires HTTPS and browser permission. Enter the ticket code manually if needed.", true);
    return;
  }
  if (!("BarcodeDetector" in window) && typeof window.jsQR !== "function") {
    showTicketScanResult("QR scanning is unavailable. Use a QR scanner or enter the ticket code manually.", true);
    return;
  }

  startTicketCamera.disabled = true;
  showTicketScanResult("Requesting camera access…");
  try {
    cameraDetector = "BarcodeDetector" in window
      ? new BarcodeDetector({ formats: ["qr_code"] })
      : null;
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
