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
