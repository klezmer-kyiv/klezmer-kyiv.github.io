/** Дрібні помічники, спільні для всіх модулів. Єдиний модуль без функції init…: це бібліотека. */

/** Перший елемент за CSS-селектором (у межах root). */
export const select = (selector, root = document) => root.querySelector(selector);

/** Усі елементи за CSS-селектором — звичайним масивом, щоб працювали map/filter. */
export const selectAll = (selector, root = document) => [...root.querySelectorAll(selector)];

/** Користувач попросив у системі менше анімацій — тоді нічого не рухаємо плавно. */
export const prefersReducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Значення для scrollTo / scrollIntoView з урахуванням цього побажання.
 * Без анімації — саме "instant": значення "auto" означає «як задано в CSS», а там може бути smooth.
 */
export const scrollBehavior = prefersReducedMotion ? "instant" : "smooth";

/** Секунди → «3:07». */
export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds || 0));
  const minutes = Math.floor(whole / 60);
  const rest = String(whole % 60).padStart(2, "0");
  return `${minutes}:${rest}`;
}

/** Обмежує число проміжком [minimum, maximum]. */
export const clamp = (value, minimum, maximum) => Math.min(maximum, Math.max(minimum, value));

/** Дані, які збирач вбудував у сторінку (див. tools/sitebuilder/pages.py, _page_data_json). */
export function readPageData() {
  return JSON.parse(select("#page-data").textContent);
}
