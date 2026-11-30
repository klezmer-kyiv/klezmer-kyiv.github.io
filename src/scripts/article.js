/**
 * Довга вступна стаття: показуємо перші абзаци й кнопку «Читати повністю».
 * Без JavaScript стаття просто видна цілком.
 */
import { select, selectAll, scrollBehavior } from "./dom.js";

const VISIBLE_PARAGRAPHS = 4; // скільки абзаців видно у згорнутій статті (останній із них згасає)
const MIN_PARAGRAPHS_TO_FOLD = 7; // коротшу статтю не згортаємо

export function initArticleFold(strings) {
  const article = select("[data-article]");
  if (!article) return;

  const paragraphs = selectAll(":scope > p:not(.sign)", article);
  if (paragraphs.length < MIN_PARAGRAPHS_TO_FOLD) return;

  const lastVisible = paragraphs[VISIBLE_PARAGRAPHS - 1];
  const hiddenParagraphs = paragraphs.slice(VISIBLE_PARAGRAPHS);
  const signature = select(".sign", article);
  const button = createToggleButton(strings.read_more);

  function setExpanded(expanded) {
    lastVisible.classList.toggle("is-fading", !expanded);
    hiddenParagraphs.forEach((paragraph) => (paragraph.hidden = !expanded));
    if (signature) signature.hidden = !expanded;
    button.setAttribute("aria-expanded", String(expanded));
    select("span", button).textContent = expanded ? strings.read_less : strings.read_more;
    // Згорнута: кнопка одразу під видимими абзацами. Розгорнута: у самому кінці статті.
    if (expanded) article.append(button);
    else lastVisible.after(button);
  }

  button.addEventListener("click", () => {
    const expand = button.getAttribute("aria-expanded") !== "true";
    setExpanded(expand);
    if (!expand) article.scrollIntoView({ behavior: scrollBehavior });
  });

  setExpanded(false);
}

function createToggleButton(label) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "more";
  button.innerHTML =
    `<span>${label}</span>` +
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
  return button;
}
