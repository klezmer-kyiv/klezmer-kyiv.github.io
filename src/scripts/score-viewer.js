/**
 * Переглядач нот: горизонтальна стрічка сторінок збірки.
 *
 * Гортати можна свайпом, стрілками, повзунком або мітками творів над стрічкою.
 * Прокручування з «прилипанням» до сторінок робить сам браузер (CSS scroll-snap);
 * скрипт лише рахує, яка сторінка зараз перша на екрані, і оновлює лічильник та мітки.
 *
 * Номери сторінок усюди рахуються від 1, як у PDF.
 */
import { select, selectAll, clamp, scrollBehavior } from "./dom.js";

const CHIP_SCROLL_PADDING_PX = 12; // щоб активна мітка не тулилась до краю

/**
 * @returns {{pageCount: number, largeImageUrl: (page: number) => string, goToPage: Function} | null}
 *          інтерфейс для лупи (lightbox.js) або null, якщо розділу нот на сторінці немає
 */
export function initScoreViewer() {
  const viewer = select("#score-viewer");
  if (!viewer) return null;

  const track = select(".sv__track", viewer);
  const pageFigures = selectAll(".sv__pg", viewer);
  const pageCount = pageFigures.length;
  const previousButton = select("[data-previous]", viewer);
  const nextButton = select("[data-next]", viewer);
  const currentPageLabel = select("[data-current-page]", viewer);
  const rangeInput = select(".sv__range", viewer);
  const chips = selectAll(".chip", viewer);
  const chipsRow = select(".sv__chips", viewer);

  /** Відстань між початками сусідніх сторінок = ширина сторінки + проміжок. */
  const pageStepPx = () =>
    (pageCount > 1 ? pageFigures[1].offsetLeft - pageFigures[0].offsetLeft : track.clientWidth) || 1;
  /** Скільки сторінок уміщається на екрані (на комп'ютері дві, на телефоні одна). */
  const pagesPerView = () => Math.max(1, Math.round((track.clientWidth + 1) / pageStepPx()));
  /** Номер першої видимої сторінки. */
  const firstVisiblePage = () => clamp(Math.round(track.scrollLeft / pageStepPx()) + 1, 1, pageCount);

  function goToPage(page, { smooth = true } = {}) {
    const target = clamp(page, 1, pageCount);
    track.scrollTo({ left: (target - 1) * pageStepPx(), behavior: smooth ? scrollBehavior : "auto" });
  }

  function updateIndicators() {
    const first = firstVisiblePage();
    const last = Math.min(pageCount, first + pagesPerView() - 1);
    currentPageLabel.textContent = last > first ? `${first}–${last}` : String(first);
    if (document.activeElement !== rangeInput) rangeInput.value = String(first);
    previousButton.disabled = first <= 1;
    nextButton.disabled = last >= pageCount;
    highlightChip(first);
  }

  /** Підсвічує мітку твору, до якого належить сторінка, і докручує ряд міток до неї. */
  function highlightChip(page) {
    let activeChip = null;
    for (const chip of chips) {
      const from = Number(chip.dataset.from);
      const to = Number(chip.dataset.to) || pageCount;
      const isActive = page >= from && page <= to;
      chip.classList.toggle("is-on", isActive);
      if (isActive) activeChip = chip;
    }
    if (!activeChip) return;
    const left = activeChip.offsetLeft - chipsRow.offsetLeft;
    const right = left + activeChip.offsetWidth;
    const hiddenOnLeft = left < chipsRow.scrollLeft;
    const hiddenOnRight = right > chipsRow.scrollLeft + chipsRow.clientWidth;
    if (hiddenOnLeft || hiddenOnRight) {
      chipsRow.scrollTo({ left: left - CHIP_SCROLL_PADDING_PX, behavior: scrollBehavior });
    }
  }

  // Подія scroll приходить частіше, ніж малюється кадр, — оновлюємо не більше разу на кадр.
  let frameRequested = false;
  track.addEventListener(
    "scroll",
    () => {
      if (frameRequested) return;
      frameRequested = true;
      requestAnimationFrame(() => {
        frameRequested = false;
        updateIndicators();
      });
    },
    { passive: true },
  );

  previousButton.addEventListener("click", () => goToPage(firstVisiblePage() - pagesPerView()));
  nextButton.addEventListener("click", () => goToPage(firstVisiblePage() + pagesPerView()));
  rangeInput.addEventListener("input", () => goToPage(Number(rangeInput.value), { smooth: false }));
  track.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight") goToPage(firstVisiblePage() + pagesPerView());
    else if (event.key === "ArrowLeft") goToPage(firstVisiblePage() - pagesPerView());
    else return;
    event.preventDefault();
  });
  chips.forEach((chip) => chip.addEventListener("click", () => goToPage(Number(chip.dataset.gotoPage))));

  // Кнопка «Ноти» в рядку твору (розділ «Твори»): прокручує до переглядача й відкриває потрібну сторінку.
  for (const button of selectAll(".pc [data-goto-page]")) {
    button.addEventListener("click", () => {
      select("#score").scrollIntoView({ behavior: scrollBehavior });
      goToPage(Number(button.dataset.gotoPage), { smooth: false });
    });
  }

  addEventListener("resize", () => requestAnimationFrame(updateIndicators));
  updateIndicators();

  return {
    pageCount,
    goToPage,
    largeImageUrl: (page) => select("img", pageFigures[page - 1]).dataset.large,
    onZoomRequest(callback) {
      selectAll(".sv__zoom", viewer).forEach((button, index) =>
        button.addEventListener("click", () => callback(index + 1)),
      );
    },
  };
}
