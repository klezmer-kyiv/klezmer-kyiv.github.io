/**
 * Точка входу скриптів сторінки. Лише вмикає модулі — логіка живе в них:
 *
 *   header.js        шапка, паралакс першого екрана, активний пункт меню
 *   reveal.js        плавна поява блоків під час прокручування
 *   article.js       згортання довгої вступної статті
 *   player.js        програвач плюс/мінус: інтерфейс
 *     playback.js      … стан і керування звуком
 *     waveform.js      … малювання хвилі запису
 *   score-viewer.js  стрічка сторінок нот
 *   lightbox.js      сторінка нот на весь екран
 *   copy-address.js  кнопка «Скопіювати адресу» в розділі «Зв'язок»
 *   dom.js           дрібні спільні помічники
 *
 * Дані сторінки (тексти кнопок, список записів) збирач кладе в <script id="page-data">.
 */
import { readPageData } from "./dom.js";
import { initHeader } from "./header.js";
import { initReveal } from "./reveal.js";
import { initArticleFold } from "./article.js";
import { initPlayer } from "./player.js";
import { initScoreViewer } from "./score-viewer.js";
import { initLightbox } from "./lightbox.js";
import { initCopyAddress } from "./copy-address.js";

const pageData = readPageData();

/**
 * Вмикає одну частину сторінки. Помилка в ній не зупиняє решту:
 * якщо, скажімо, зламається шапка, програвач і ноти все одно працюватимуть.
 */
function start(name, init) {
  try {
    return init();
  } catch (error) {
    console.error(`Не вдалося ввімкнути «${name}».`, error);
    return null;
  }
}

start("поява блоків", () => initReveal());
start("шапка", () => initHeader());
start("стаття", () => initArticleFold(pageData.strings));
start("програвач", () => initPlayer(pageData));
const scoreViewer = start("ноти", () => initScoreViewer());
if (scoreViewer) {
  start("лупа", () => initLightbox(scoreViewer));
}
start("копіювання адреси", () => initCopyAddress(pageData.strings));
