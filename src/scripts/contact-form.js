/**
 * Форма зв'язку — це зручний спосіб написати упорядниці листа.
 *
 * Сайт нічого не зберігає й нікуди не надсилає сам: форма складає лист (адресат, тема, текст)
 * і відкриває його в поштовій програмі відвідувача — лишається натиснути «Надіслати».
 * Лист приходить на пошту упорядниці як звичайний, і відповісти на нього можна кнопкою «Відповісти».
 *
 * Для тих, у кого поштова програма не налаштована, поруч є кнопка «Скопіювати адресу».
 */
import { select } from "./dom.js";

const COPIED_NOTE_DURATION_MS = 2500; // скільки тримається підпис «Адресу скопійовано»

export function initContactForm(strings) {
  const form = select("[data-contact-form]");
  if (!form) return;

  const { recipient, subject } = form.dataset;
  const status = select("[data-form-status]", form);

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));
    location.href = buildMailLink(recipient, `${subject} — ${fields.topic}`, composeLetter(fields));
    status.textContent = strings.form_opened;
  });

  const copyButton = select("[data-copy-address]");
  copyButton?.addEventListener("click", async () => {
    const label = copyButton.textContent;
    try {
      await navigator.clipboard.writeText(recipient);
      copyButton.textContent = strings.address_copied;
      setTimeout(() => (copyButton.textContent = label), COPIED_NOTE_DURATION_MS);
    } catch {
      // Браузер не дав доступу до буфера обміну — адресу видно поруч, її можна виділити вручну.
    }
  });
}

/** Текст листа: повідомлення і, якщо відвідувач назвався, підпис. */
function composeLetter(fields) {
  const name = (fields.name || "").trim();
  return name ? `${fields.message}\n\n${name}` : fields.message;
}

/** Посилання mailto:, яке відкриває поштову програму з готовим листом. */
function buildMailLink(recipient, subject, body) {
  const query = new URLSearchParams({ subject, body }).toString();
  // URLSearchParams кодує пробіл як «+», а поштові програми чекають «%20».
  return `mailto:${recipient}?${query.replace(/\+/g, "%20")}`;
}
