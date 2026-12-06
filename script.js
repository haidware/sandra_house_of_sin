const menuToggle = document.querySelector(".menu-toggle");
const navLinks = document.querySelector(".nav-links");

if (menuToggle && navLinks) {
  menuToggle.addEventListener("click", () => {
    const isOpen = navLinks.classList.toggle("is-open");
    menuToggle.setAttribute("aria-expanded", String(isOpen));
  });

  navLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("is-open");
      menuToggle.setAttribute("aria-expanded", "false");
    });
  });
}

const eventSlider = document.querySelector(".home-event-slider");
if (eventSlider) {
  document.querySelectorAll("[data-slide]").forEach((button) => {
    button.addEventListener("click", () => {
      const direction = button.dataset.slide === "next" ? 1 : -1;
      eventSlider.scrollBy({
        left: direction * Math.max(eventSlider.clientWidth * 0.78, 280),
        behavior: "smooth"
      });
    });
  });
}

const featureSlides = Array.from(document.querySelectorAll("[data-feature-slide]"));
const featureDots = Array.from(document.querySelectorAll("[data-feature-goto]"));
if (featureSlides.length > 0) {
  const slideCount = featureSlides.length;
  let activeFeature = featureSlides.findIndex((slide) => slide.classList.contains("is-active"));
  if (activeFeature < 0) activeFeature = 0;

  const showFeature = (index) => {
    activeFeature = (index + slideCount) % slideCount;
    featureSlides.forEach((slide, slideIndex) => {
      const active = slideIndex === activeFeature;
      slide.classList.toggle("is-active", active);
      slide.setAttribute("aria-hidden", String(!active));
    });
    featureDots.forEach((dot, dotIndex) => {
      const active = dotIndex === activeFeature;
      dot.classList.toggle("active", active);
      dot.setAttribute("aria-pressed", String(active));
    });
    const counter = document.querySelector(".feature-pagination small");
    if (counter) counter.textContent = `${String(activeFeature + 1).padStart(2, "0")} / ${String(slideCount).padStart(2, "0")}`;
  };

  document.querySelectorAll("[data-feature-step]").forEach((button) => {
    button.addEventListener("click", () => {
      showFeature(activeFeature + Number(button.dataset.featureStep));
    });
  });
  featureDots.forEach((dot) => {
    dot.addEventListener("click", () => showFeature(Number(dot.dataset.featureGoto)));
  });
}

const summaryPackage = document.querySelector("#summary-package");
const summaryTotal = document.querySelector("#summary-total");
const summaryCheckoutTotal = document.querySelector("#summary-checkout-total");
const payButton = document.querySelector("#pay-button");
const paymentStatus = document.querySelector("#payment-status");

function updateSummary() {
  const packageRadios = document.querySelectorAll('input[name="package"]');
  if (!packageRadios.length) return;
  const selected = document.querySelector('input[name="package"]:checked');
  if (!selected) return;
  const price = Number(selected.dataset.price);
  if (summaryPackage) summaryPackage.textContent = selected.value;
  if (summaryTotal) summaryTotal.textContent = `₦${price.toLocaleString("en-NG")}`;
  if (summaryCheckoutTotal) summaryCheckoutTotal.textContent = `₦${price.toLocaleString("en-NG")}`;
  if (payButton) payButton.firstChild.textContent = `Pay ₦${price.toLocaleString("en-NG")} with Paystack `;
}

document.addEventListener("change", (event) => {
  if (event.target.matches('input[name="package"]')) updateSummary();
});

window.updateBookingSummary = updateSummary;
window.selectBookingPackage = (slug) => {
  const packageRadios = Array.from(document.querySelectorAll('input[name="package"]'));
  const matchingPackage = packageRadios.find((radio) =>
    radio.dataset.packageSlug === slug || radio.value.toLowerCase() === slug.toLowerCase()
  );
  if (matchingPackage) {
    matchingPackage.checked = true;
    updateSummary();
  }
};

const packageFromQuery = new URLSearchParams(window.location.search).get("package");
const packageFromHash = window.location.hash.startsWith("#package-")
  ? window.location.hash.slice("#package-".length)
  : null;
const requestedPackage = packageFromQuery || packageFromHash;
if (requestedPackage) window.selectBookingPackage(requestedPackage);
updateSummary();

const checkoutDialog = document.querySelector("#checkout-dialog");
const checkoutForm = document.querySelector("#checkout-form");
const checkoutEmail = document.querySelector("#checkout-email");
const checkoutStatus = document.querySelector("#checkout-status");
const checkoutSubmit = document.querySelector("#checkout-submit");
const packageSection = document.querySelector("#event-packages");
let selectedEventPackage = null;

if (checkoutDialog && checkoutForm && packageSection) {
  const setCheckoutStatus = (message, isError = false) => {
    checkoutStatus.textContent = message;
    checkoutStatus.classList.toggle("is-error", isError);
  };

  packageSection.addEventListener("click", (event) => {
    const button = event.target.closest("[data-book-package]");
    if (!button) return;
    if (button.dataset.packageBookingUrl) {
      window.location.assign(button.dataset.packageBookingUrl);
      return;
    }
    selectedEventPackage = button.dataset.packageSlug;
    document.querySelector("#checkout-selection").textContent =
      `${button.dataset.packageName} · ₦${Number(button.dataset.packagePrice).toLocaleString("en-NG")}`;
    setCheckoutStatus("");
    checkoutForm.reset();
    checkoutDialog.showModal();
    checkoutEmail.focus();
  });

  document.querySelector("#checkout-cancel").addEventListener("click", () => {
    checkoutDialog.close();
  });
  checkoutDialog.addEventListener("click", (event) => {
    if (event.target === checkoutDialog) checkoutDialog.close();
  });
  checkoutForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!selectedEventPackage || !packageSection.dataset.eventSlug) {
      setCheckoutStatus("This event package is not available. Please refresh and try again.", true);
      return;
    }

    checkoutSubmit.disabled = true;
    setCheckoutStatus("Opening secure Paystack checkout…");
    try {
      const response = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_slug: packageSection.dataset.eventSlug,
          package_slug: selectedEventPackage,
          email: checkoutEmail.value.trim()
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start Paystack checkout.");

      const checkoutUrl = new URL(result.authorization_url);
      if (checkoutUrl.origin !== "https://checkout.paystack.com") {
        throw new Error("Paystack returned an invalid checkout link.");
      }
      window.location.assign(checkoutUrl.href);
    } catch (error) {
      setCheckoutStatus(error.message, true);
      checkoutSubmit.disabled = false;
    }
  });
}

const bookingForm = document.querySelector("#booking-form");
if (bookingForm) {
  const setPaymentStatus = (message, type = "") => {
    if (!paymentStatus) return;
    paymentStatus.textContent = message;
    paymentStatus.classList.toggle("is-error", type === "error");
    paymentStatus.classList.toggle("is-success", type === "success");
  };

  async function verifyPaymentRedirect() {
    const url = new URL(window.location.href);
    if (url.searchParams.get("payment") !== "verify") return;
    const reference = url.searchParams.get("reference") || url.searchParams.get("trxref");
    if (!reference) {
      setPaymentStatus("No payment reference was returned. If you paid, contact us for help.", "error");
      return;
    }

    if (payButton) payButton.disabled = true;
    setPaymentStatus("Verifying your Paystack payment…");
    try {
      const response = await fetch("/api/payments/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reference })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not verify the payment.");
      if (!result.verified) {
        setPaymentStatus("Paystack has not confirmed this payment yet. Please contact us with your payment reference.", "error");
        return;
      }

      setPaymentStatus(
        `Payment confirmed: ${result.package_name} for ${result.event_title}.`,
        "success"
      );
      url.searchParams.delete("payment");
      url.searchParams.delete("reference");
      url.searchParams.delete("trxref");
      window.history.replaceState({}, "", url);
    } catch (error) {
      setPaymentStatus(error.message, "error");
    } finally {
      if (payButton) payButton.disabled = false;
    }
  }

  bookingForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(bookingForm);
    const selected = bookingForm.querySelector('input[name="package"]:checked');
    const eventSlug = new URLSearchParams(window.location.search).get("event")
      || bookingForm.dataset.eventSlug;
    if (!eventSlug || !selected || !selected.dataset.packageSlug) {
      setPaymentStatus("Choose an available event package before continuing.", "error");
      return;
    }

    if (payButton) payButton.disabled = true;
    setPaymentStatus("Connecting to secure Paystack checkout…");
    try {
      const response = await fetch("/api/payments/initialize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_slug: eventSlug,
          package_slug: selected.dataset.packageSlug,
          name: data.get("name"),
          email: data.get("email"),
          phone: data.get("phone"),
          preferred_date: data.get("date")
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not start Paystack checkout.");

      const checkoutUrl = new URL(result.authorization_url);
      if (checkoutUrl.origin !== "https://checkout.paystack.com") {
        throw new Error("Paystack returned an invalid checkout link.");
      }
      window.location.assign(checkoutUrl.href);
    } catch (error) {
      setPaymentStatus(error.message, "error");
      if (payButton) payButton.disabled = false;
    }
  });

  verifyPaymentRedirect();
}
