/**
 * Лупа: сторінка нот на весь екран у вікні <dialog>.
 * Клік по сторінці збільшує її ще раз (до читання дрібних штрихів), стрілки й свайп гортають.
 */
import { select } from "./dom.js";

const SWIPE_DISTANCE_PX = 60; // коротший рух пальцем вважаємо дотиком, а не гортанням

/** @param scoreViewer інтерфейс переглядача нот (див. initScoreViewer у score-viewer.js) */
export function initLightbox(scoreViewer) {
  const dialog = select("#lightbox");
  const image = select("[data-image]", dialog);
  const counter = select("[data-counter]", dialog);
  const scrollArea = select("[data-scroll]", dialog);
  const { pageCount } = scoreViewer;
  let currentPage = 1;

  const isZoomed = () => dialog.classList.contains("is-zoom");

  function showPage(page) {
    // Гортання по колу: після останньої сторінки — перша.
    currentPage = ((page - 1 + pageCount) % pageCount) + 1;
    image.src = scoreViewer.largeImageUrl(currentPage);
    image.alt = scoreViewer.pageLabel(currentPage);
    counter.textContent = `${currentPage} / ${pageCount}`;
    scrollArea.scrollTo(0, 0);
    preloadNeighbours();
  }

  /** Заздалегідь завантажує сусідні сторінки, щоб гортання не чекало мережі. */
  function preloadNeighbours() {
    for (const page of [currentPage - 1, currentPage + 1]) {
      if (page >= 1 && page <= pageCount) new Image().src = scoreViewer.largeImageUrl(page);
    }
  }

  function open(page) {
    showPage(page);
    dialog.classList.remove("is-zoom");
    document.documentElement.style.overflow = "hidden"; // сторінка під лупою не прокручується
    dialog.showModal();
  }

  dialog.addEventListener("close", () => {
    document.documentElement.style.overflow = "";
    scoreViewer.goToPage(currentPage, { smooth: false }); // стрічка лишається там, де читач закрив лупу
  });

  scoreViewer.onZoomRequest(open);
  image.addEventListener("click", () => dialog.classList.toggle("is-zoom"));
  select("[data-previous]", dialog).addEventListener("click", () => showPage(currentPage - 1));
  select("[data-next]", dialog).addEventListener("click", () => showPage(currentPage + 1));
  select("[data-close]", dialog).addEventListener("click", () => dialog.close());

  dialog.addEventListener("keydown", (event) => {
    // У збільшеному режимі стрілки прокручують саму сторінку — гортання їм не заважає.
    if (isZoomed()) return;
    if (event.key === "ArrowRight") showPage(currentPage + 1);
    else if (event.key === "ArrowLeft") showPage(currentPage - 1);
    else return;
    event.preventDefault();
  });

  // Свайп ліворуч/праворуч. У збільшеному режимі не гортаємо: там палець рухає саму сторінку.
  let touchStartX = null;
  scrollArea.addEventListener(
    "touchstart",
    (event) => {
      const singleFinger = event.touches.length === 1;
      touchStartX = singleFinger && !isZoomed() ? event.touches[0].clientX : null;
    },
    { passive: true },
  );
  scrollArea.addEventListener("touchend", (event) => {
    if (touchStartX === null) return;
    const distance = event.changedTouches[0].clientX - touchStartX;
    if (Math.abs(distance) > SWIPE_DISTANCE_PX) showPage(currentPage + (distance < 0 ? 1 : -1));
    touchStartX = null;
  });
}
