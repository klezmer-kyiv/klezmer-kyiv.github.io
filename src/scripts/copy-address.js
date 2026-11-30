/**
 * Кнопка «Скопіювати адресу» в розділі «Зв'язок».
 * Адресу бере з атрибута data-copy-address самої кнопки; після копіювання
 * на кілька секунд замінює підпис на «Адресу скопійовано».
 */
import { select } from "./dom.js";

const COPIED_NOTE_DURATION_MS = 2500;

export function initCopyAddress(strings) {
  const button = select("[data-copy-address]");
  if (!button) return;

  const label = button.textContent;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copyAddress);
    } catch {
      return; // браузер не дав доступу до буфера обміну — адресу видно поруч, її можна виділити вручну
    }
    button.textContent = strings.address_copied;
    setTimeout(() => (button.textContent = label), COPIED_NOTE_DURATION_MS);
  });
}
