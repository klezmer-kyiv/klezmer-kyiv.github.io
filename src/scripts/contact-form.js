/**
 * Форма зв'язку. Повідомлення має дійти на пошту упорядниці, а сайт не має власного сервера,
 * тому є два шляхи:
 *
 *   1. Через сервіс пересилання Web3Forms — у фоні, відвідувач лишається на сторінці.
 *      Працює, коли в змісті сайту вказано ключ форми (поле contact_form_key у content/site.yml).
 *   2. Через поштову програму відвідувача — форма відкриває в ній готовий лист
 *      (адресат, тема й текст уже заповнені), лишається натиснути «Надіслати».
 *      Використовується, коли ключа немає, і як запасний шлях, якщо сервіс не відповів.
 *
 * Адресу сервісу, ключ і пошту збирач кладе в атрибути data-… форми (sections/contact.html).
 */
import { select } from "./dom.js";

const RELAY_TIMEOUT_MS = 15000; // довше відвідувач чекати не буде — переходимо на запасний шлях

export function initContactForm(strings) {
  const form = select("[data-contact-form]");
  if (!form) return;

  const status = select("[data-form-status]", form);
  const submitButton = select('button[type="submit"]', form);
  const { relayEndpoint, accessKey, recipient, subject } = form.dataset;

  function showStatus(text, kind) {
    status.textContent = text;
    status.dataset.kind = kind; // "progress" | "success" | "note" — за ним CSS обирає колір
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));

    // Поле-пастку заповнюють лише боти: вдаємо успіх і нічого не надсилаємо.
    if (fields.botcheck) {
      showStatus(strings.form_sent, "success");
      return;
    }

    if (!accessKey) {
      openInMailApp(recipient, subject, fields);
      showStatus(strings.form_mail_app, "note");
      return;
    }

    submitButton.disabled = true;
    showStatus(strings.form_sending, "progress");
    try {
      await sendThroughRelay(relayEndpoint, accessKey, subject, fields);
      form.reset();
      showStatus(strings.form_sent, "success");
    } catch (error) {
      console.error("Форма зв'язку: сервіс пересилання не спрацював, відкриваємо поштову програму.", error);
      openInMailApp(recipient, subject, fields);
      showStatus(strings.form_mail_app, "note");
    } finally {
      submitButton.disabled = false;
    }
  });
}

/** Надсилає повідомлення через Web3Forms; кидає помилку, якщо сервіс відмовив або не встиг відповісти. */
async function sendThroughRelay(endpoint, accessKey, subject, fields) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      access_key: accessKey,
      subject: `${subject} — ${fields.topic}`,
      from_name: fields.name,
      name: fields.name,
      email: fields.email, // на цю адресу упорядниця відповість кнопкою «Відповісти»
      topic: fields.topic,
      message: fields.message,
    }),
    signal: AbortSignal.timeout(RELAY_TIMEOUT_MS),
  });
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.message || response.statusText);
}

/** Відкриває поштову програму відвідувача з готовим листом. */
function openInMailApp(recipient, subject, fields) {
  const body = `${fields.message}\n\n${fields.name}\n${fields.email}`;
  const query = new URLSearchParams({ subject: `${subject} — ${fields.topic}`, body });
  // URLSearchParams кодує пробіл як «+», а поштові програми чекають «%20».
  location.href = `mailto:${recipient}?${query.toString().replace(/\+/g, "%20")}`;
}
