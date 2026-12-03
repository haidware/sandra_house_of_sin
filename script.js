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

const bookingForm = document.querySelector("#booking-form");
if (bookingForm) {
  bookingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const data = new FormData(bookingForm);
    const name = data.get("name");
    const email = data.get("email");
    const phone = data.get("phone");
    const selected = document.querySelector('input[name="package"]:checked');
    const total = Number(selected.dataset.price);

    const paystackPublicKey = "pk_test_REPLACE_WITH_YOUR_PUBLIC_KEY";
    if (paystackPublicKey.includes("REPLACE")) {
      alert(`Thanks, ${name}. Your booking details are ready. Add the Paystack public key to script.js to enable live payments.`);
      return;
    }
    if (!window.PaystackPop) {
      alert("The Paystack checkout could not load. Please check your connection and try again.");
      return;
    }

    const handler = window.PaystackPop.setup({
      key: paystackPublicKey,
      email,
      amount: total * 100,
      currency: "NGN",
      metadata: {
        custom_fields: [
          { display_name: "Full Name", variable_name: "full_name", value: name },
          { display_name: "Phone Number", variable_name: "phone_number", value: phone },
          { display_name: "Preferred Date", variable_name: "preferred_date", value: data.get("date") },
          { display_name: "Package", variable_name: "package", value: selected.value }
        ]
      },
      callback: () => {
        alert("Payment successful. Sandra's House of Sin will contact you to confirm the booking.");
        bookingForm.reset();
        updateSummary();
      },
      onClose: () => {}
    });
    handler.openIframe();
  });
}
