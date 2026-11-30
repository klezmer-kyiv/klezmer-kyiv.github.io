/**
 * Форма зв'язку: надсилає повідомлення у фоні, не забираючи читача зі сторінки.
 *
 * Листи пересилає сервіс FormSubmit (адресу збирач кладе в data-ajax-endpoint форми).
 * Якщо скрипт не спрацює, форма надішлеться звичайним способом — на адресу з атрибута action.
 */
import { select } from "./dom.js";

export function initContactForm(strings) {
  const form = select("[data-contact-form]");
  if (!form) return;

  const status = select("[data-form-status]", form);
  const submitButton = select('button[type="submit"]', form);

  function showStatus(text, kind) {
    status.textContent = text;
    status.dataset.kind = kind; // "progress" | "success" | "error" — за ним CSS обирає колір
  }

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(form));

    // Поле-пастка заповнюють лише боти: вдаємо успіх і нічого не надсилаємо.
    if (fields._honey) {
      showStatus(strings.form_sent, "success");
      return;
    }

    submitButton.disabled = true;
    showStatus(strings.form_sending, "progress");
    try {
      const response = await fetch(form.dataset.ajaxEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(fields),
      });
      const result = await response.json();
      // FormSubmit повертає success рядком: "true" або "false".
      if (!response.ok || String(result.success) !== "true") throw new Error(result.message || response.statusText);
      form.reset();
      showStatus(strings.form_sent, "success");
    } catch (error) {
      console.error("Форма зв'язку: повідомлення не надіслано.", error);
      showStatus(strings.form_failed, "error");
    } finally {
      submitButton.disabled = false;
    }
  });
}
