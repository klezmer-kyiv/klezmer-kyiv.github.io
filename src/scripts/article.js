/**
 * Довга вступна стаття: показуємо перші абзаци й кнопку «Читати повністю».
 * Без JavaScript стаття просто видна цілком, а кнопка лишається схованою.
 *
 * Розмітка — sections/about.html: data-article — стаття, data-article-toggle — кнопка
 * (з підписом у data-label), data-signature — підпис авторки.
 */
import { select, selectAll, scrollBehavior } from "./dom.js";

const VISIBLE_PARAGRAPHS = 4; // скільки абзаців видно у згорнутій статті (останній із них згасає)
const MIN_PARAGRAPHS_TO_FOLD = 7; // коротшу статтю не згортаємо

export function initArticleFold(strings) {
  const article = select("[data-article]");
  const button = select("[data-article-toggle]");
  if (!article || !button) return;

  const paragraphs = selectAll(":scope > p:not([data-signature])", article);
  if (paragraphs.length < MIN_PARAGRAPHS_TO_FOLD) return;

  const lastVisible = paragraphs[VISIBLE_PARAGRAPHS - 1];
  // Ховаємо все, що йде після останнього видимого абзацу: абзаци, списки, цитати, підпис.
  const foldedElements = selectAll(":scope > *", article).filter(
    (element) => element !== button && lastVisible.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING,
  );
  const label = select("[data-label]", button);

  function setExpanded(expanded) {
    lastVisible.classList.toggle("is-fading", !expanded);
    foldedElements.forEach((element) => (element.hidden = !expanded));
    button.setAttribute("aria-expanded", String(expanded));
    label.textContent = expanded ? strings.read_less : strings.read_more;
    // Згорнута: кнопка одразу під видимими абзацами. Розгорнута: у самому кінці статті.
    if (expanded) article.append(button);
    else lastVisible.after(button);
  }

  button.addEventListener("click", () => {
    const expand = button.getAttribute("aria-expanded") !== "true";
    setExpanded(expand);
    if (!expand) article.scrollIntoView({ behavior: scrollBehavior });
  });

  button.hidden = false;
  setExpanded(false);
}
