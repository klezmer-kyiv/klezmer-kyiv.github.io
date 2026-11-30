/**
 * Шапка сайту й перший екран:
 *   • шапка дістає тло після початку прокручування й ховається, коли читач гортає вниз;
 *   • картина першого екрана повільно зсувається (паралакс);
 *   • у меню підсвічується розділ, який зараз на екрані.
 */
import { select, selectAll, prefersReducedMotion, clamp } from "./dom.js";

const SOLID_HEADER_AFTER_PX = 40; // відколи шапці потрібне тло
const HIDE_HEADER_AFTER_PX = 500; // вище цієї позначки шапку не ховаємо
const SCROLL_DIRECTION_TOLERANCE_PX = 6; // щоб шапка не смикалась від дрібних рухів
const MENU_SECTION_IDS = ["about", "pieces", "score", "download", "contact"];

export function initHeader() {
  const header = select("#site-header");
  const hero = select(".hero");
  let lastScrollY = scrollY;
  let frameRequested = false;

  function update() {
    frameRequested = false;
    const y = scrollY;
    header.classList.toggle("is-scrolled", y > SOLID_HEADER_AFTER_PX);

    const scrollingDown = y > lastScrollY + SCROLL_DIRECTION_TOLERANCE_PX;
    const scrollingUp = y < lastScrollY - SCROLL_DIRECTION_TOLERANCE_PX;
    if (y > HIDE_HEADER_AFTER_PX && scrollingDown) {
      header.classList.add("is-hidden");
    } else if (scrollingUp || y < HIDE_HEADER_AFTER_PX) {
      header.classList.remove("is-hidden");
    }
    lastScrollY = y;

    // --p (0…1) — наскільки перший екран уже прокручено; CSS рухає за ним картину й заголовок.
    if (hero && !prefersReducedMotion) {
      const progress = clamp(y / hero.offsetHeight, 0, 1);
      hero.style.setProperty("--p", progress.toFixed(4));
    }
  }

  // Подія scroll приходить частіше, ніж малюється кадр, — рахуємо не більше разу на кадр.
  addEventListener(
    "scroll",
    () => {
      if (!frameRequested) {
        frameRequested = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();

  highlightCurrentMenuItem();
}

function highlightCurrentMenuItem() {
  const links = selectAll(".hd__nav a");
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const currentHref = `#${entry.target.id}`;
        links.forEach((link) => link.classList.toggle("is-on", link.getAttribute("href") === currentHref));
      }
    },
    // «Поточний» розділ — той, що перетинає вузьку смугу посередині екрана.
    { rootMargin: "-45% 0px -50% 0px" },
  );
  for (const id of MENU_SECTION_IDS) {
    const section = document.getElementById(id);
    if (section) observer.observe(section);
  }
}
