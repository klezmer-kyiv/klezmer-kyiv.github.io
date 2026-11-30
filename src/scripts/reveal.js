/**
 * Поява блоків: елемент з атрибутом data-reveal стає видимим (клас is-visible),
 * коли доходить до екрана. Саму анімацію описано в styles/02-elements.css.
 *
 * Ховаються такі елементи лише тоді, коли скрипти працюють (клас js на <html>, див. page.html):
 * без JavaScript уся сторінка видна одразу.
 */
import { selectAll } from "./dom.js";

// Блок показуємо, коли він зайшов на екран хоча б трохи: на 8% своєї висоти і на 8% вище нижнього краю.
const VISIBLE_SHARE = 0.08;
const BOTTOM_MARGIN = "0px 0px -8% 0px";

export function initReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target); // показуємо один раз, назад не ховаємо
        }
      }
    },
    { rootMargin: BOTTOM_MARGIN, threshold: VISIBLE_SHARE },
  );

  for (const element of selectAll("[data-reveal]")) {
    if (element.closest("[data-hero]")) {
      // Перший екран видно одразу — показуємо без очікування прокручування.
      requestAnimationFrame(() => element.classList.add("is-visible"));
    } else {
      observer.observe(element);
    }
  }
}
