/**
 * Поява блоків: елемент з атрибутом data-reveal стає видимим (клас «in»),
 * коли доходить до екрана. Саму анімацію описано в styles/02-elements.css.
 */
import { selectAll } from "./dom.js";

export function initReveal() {
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target); // показуємо один раз, назад не ховаємо
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );

  for (const element of selectAll("[data-reveal]")) {
    if (element.closest(".hero")) {
      // Перший екран видно одразу — показуємо без очікування прокручування.
      requestAnimationFrame(() => element.classList.add("in"));
    } else {
      observer.observe(element);
    }
  }
}
