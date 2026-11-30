/**
 * Точка входу скриптів сторінки. Лише вмикає модулі — логіка живе в них:
 *
 *   header.js        шапка, паралакс першого екрана, активний пункт меню
 *   reveal.js        плавна поява блоків під час прокручування
 *   article.js       згортання довгої вступної статті
 *   player.js        програвач плюс/мінус (waveform.js малює хвилю запису)
 *   score-viewer.js  стрічка сторінок нот
 *   lightbox.js      сторінка нот на весь екран
 *   copy-address.js  кнопка «Скопіювати адресу» в розділі «Зв'язок»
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

initHeader();
initReveal();
initArticleFold(pageData.strings);
initPlayer(pageData);

const scoreViewer = initScoreViewer();
if (scoreViewer) {
  initLightbox(scoreViewer);
}

initCopyAddress(pageData.strings);
