// Ad ve soyad doğrulanmış değil; düzenlemek için bu boş alanı doldur.
const ownerName = "";
const nav = document.querySelector(".nav");
const menuToggle = document.querySelector(".menu-toggle");
const nameTargets = document.querySelectorAll("[data-owner-name]");
const nameIntro = document.querySelector("[data-name-intro]");

if (ownerName.trim()) {
  nameTargets.forEach((target) => { target.textContent = ownerName.trim() + " "; target.hidden = false; });
  if (nameIntro) nameIntro.textContent = "18 yaşında, Doğuş Üniversitesi İnternet ve Ağ Teknolojileri bölümü öğrencisiyim.";
}
function setMenu(open) {
  if (!nav || !menuToggle) return;
  nav.classList.toggle("open", open);
  menuToggle.setAttribute("aria-expanded", String(open));
  menuToggle.setAttribute("aria-label", open ? "Menüyü kapat" : "Menüyü aç");
}
if (nav && menuToggle) {
  menuToggle.addEventListener("click", () => setMenu(menuToggle.getAttribute("aria-expanded") !== "true"));
  nav.querySelectorAll("a").forEach((link) => link.addEventListener("click", () => setMenu(false)));
  const closeOnEscape = (event) => {
    if (event.key === "Escape" && menuToggle.getAttribute("aria-expanded") === "true") { setMenu(false); menuToggle.focus(); }
  };
  nav.addEventListener("keydown", closeOnEscape);
  document.addEventListener("keydown", closeOnEscape);
}
document.body.classList.add("js-enabled");
const revealItems = document.querySelectorAll("[data-reveal]");
if ("IntersectionObserver" in window && revealItems.length) {
  revealItems.forEach((item) => item.classList.add("is-pending"));
  const revealObserver = new IntersectionObserver((entries, observer) => entries.forEach((entry) => {
    if (entry.isIntersecting) { entry.target.classList.remove("is-pending"); entry.target.classList.add("is-visible"); observer.unobserve(entry.target); }
  }), { threshold: 0.12, rootMargin: "0px 0px -28px 0px" });
  revealItems.forEach((item) => revealObserver.observe(item));
} else revealItems.forEach((item) => item.classList.add("is-visible"));

const navLinks = [...document.querySelectorAll(".nav-link[href^='#']")];
const sections = navLinks.map((link) => document.querySelector(link.getAttribute("href"))).filter(Boolean);
if ("IntersectionObserver" in window && sections.length) {
  const sectionObserver = new IntersectionObserver((entries) => {
    const current = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!current) return;
    navLinks.forEach((link) => {
      const active = link.getAttribute("href") === "#" + current.target.id;
      link.classList.toggle("active", active);
      if (active) link.setAttribute("aria-current", "location"); else link.removeAttribute("aria-current");
    });
  }, { rootMargin: "-18% 0px -68% 0px" });
  sections.forEach((section) => sectionObserver.observe(section));
}
