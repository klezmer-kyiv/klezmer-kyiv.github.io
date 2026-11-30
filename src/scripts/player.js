/**
 * Програвач записів: інтерфейс. Сам звук і його стан — у playback.js.
 *
 * Керування є у двох місцях і завжди показує однаковий стан:
 *   • рядок твору в розділі «Твори» (кнопка, перемикач плюс/мінус, хвиля);
 *   • міні-програвач унизу екрана, що з'являється, коли починає грати запис.
 *
 * Елементи шукаються за атрибутами data-… (див. sections/pieces.html і widgets/mini_player.html):
 *   data-piece="N" — рядок твору, data-play — кнопка, data-mode="plus|minus" — перемикач,
 *   data-waveform — хвиля, по якій можна перемотувати.
 */
import { select, selectAll, formatTime, clamp, scrollBehavior } from "./dom.js";
import { createPlayback } from "./playback.js";
import { drawWaveform } from "./waveform.js";

const KEYBOARD_SEEK_STEP_SEC = 5;
const MINI_PLAYER_HIDE_DELAY_MS = 600; // тривалість анімації зникнення в CSS
const PRIMARY_MOUSE_BUTTON = 0;

export function initPlayer(pageData) {
  const { pieces, strings } = pageData;
  const audio = { plus: select("#audio-plus"), minus: select("#audio-minus") };
  const playback = createPlayback(pieces, audio, { onChange: updateControls, onPieceLoaded: showPieceInMiniPlayer });
  if (!pieces.some(playback.hasAudio)) return;

  /** Рядки творів: індекс твору береться з атрибута data-piece, а не з порядку в розмітці. */
  const rows = selectAll("[data-piece]").map((element) => ({
    element,
    pieceIndex: Number(element.dataset.piece),
    playButton: select("[data-play]", element),
    modeButtons: selectAll("[data-mode]", element),
    waveform: select("[data-waveform]", element),
  }));

  const miniPlayerRoot = select("#mini-player");
  const miniPlayer = {
    root: miniPlayerRoot,
    playButton: select("[data-play]", miniPlayerRoot),
    title: select("[data-title]", miniPlayerRoot),
    time: select("[data-time]", miniPlayerRoot),
    waveform: select("[data-waveform]", miniPlayerRoot),
    modeButtons: selectAll("[data-mode]", miniPlayerRoot),
    closeButton: select("[data-close]", miniPlayerRoot),
  };

  // ---------- відображення стану ----------

  /** Приводить усі кнопки й перемикачі у відповідність до стану відтворення. */
  function updateControls() {
    const playing = playback.isPlaying();

    for (const row of rows) {
      const isCurrent = row.pieceIndex === playback.pieceIndex;
      const isActive = isCurrent && playing;
      row.element.classList.toggle("is-current", isCurrent);
      if (row.playButton) {
        row.playButton.classList.toggle("is-playing", isActive);
        const action = isActive ? strings.pause : strings.play;
        row.playButton.setAttribute("aria-label", `${action}: ${pieces[row.pieceIndex].title}`);
      }
      markActiveMode(row.modeButtons);
    }

    miniPlayer.playButton.classList.toggle("is-playing", playing);
    miniPlayer.playButton.setAttribute("aria-label", playing ? strings.pause : strings.play);
    markActiveMode(miniPlayer.modeButtons);
    const piece = playback.currentPiece();
    miniPlayer.modeButtons.forEach((button) => (button.disabled = Boolean(piece) && !piece[button.dataset.mode]));

    if (playing) {
      showMiniPlayer();
      startAnimation();
    }
    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    paintAllWaveforms();
  }

  function markActiveMode(buttons) {
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === playback.mode)));
  }

  function showPieceInMiniPlayer(piece, index) {
    miniPlayer.title.textContent = `${String(index + 1).padStart(2, "0")} · ${piece.title}`;
    describeForOperatingSystem(piece);
  }

  let hideTimer = 0;
  function showMiniPlayer() {
    clearTimeout(hideTimer); // якщо програвач саме зникав — зникнення скасовується
    miniPlayer.root.hidden = false;
    document.body.classList.add("has-mini-player");
    requestAnimationFrame(() => miniPlayer.root.classList.add("is-on"));
  }

  function closeMiniPlayer() {
    playback.pause();
    miniPlayer.root.classList.remove("is-on");
    document.body.classList.remove("has-mini-player");
    hideTimer = setTimeout(() => (miniPlayer.root.hidden = true), MINI_PLAYER_HIDE_DELAY_MS);
  }

  // ---------- хвилі ----------

  const hoverFractions = new Map(); // полотно → позиція курсора над ним (0…1)

  function paintWaveform(wrapper, pieceIndex) {
    const isCurrent = pieceIndex === playback.pieceIndex;
    const progress = isCurrent ? playback.progress() : 0;
    const canvas = select("canvas", wrapper);
    drawWaveform(canvas, pieces[pieceIndex].peaks, progress, hoverFractions.get(canvas) ?? null);
    wrapper.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
    if (isCurrent) {
      // Читач екрана озвучить «1:23 з 3:33» замість голого відсотка.
      const position = `${formatTime(playback.currentTime())} / ${formatTime(playback.duration())}`;
      wrapper.setAttribute("aria-valuetext", position);
    }
  }

  /** Хвиля поточного твору в його рядку та в міні-програвачі — те, що змінюється під час відтворення. */
  function paintCurrentWaveforms() {
    if (playback.pieceIndex < 0) return;
    const currentRow = rows.find((row) => row.pieceIndex === playback.pieceIndex);
    if (currentRow?.waveform) paintWaveform(currentRow.waveform, playback.pieceIndex);
    paintWaveform(miniPlayer.waveform, playback.pieceIndex);
    miniPlayer.time.textContent = `${formatTime(playback.currentTime())} / ${formatTime(playback.duration())}`;
  }

  /** Усі хвилі сторінки: після зміни твору, розміру вікна або стану. */
  function paintAllWaveforms() {
    for (const row of rows) {
      if (row.waveform) paintWaveform(row.waveform, row.pieceIndex);
    }
    paintCurrentWaveforms();
  }

  /** Поки запис грає, перемальовуємо його хвилю кожен кадр; на паузі цикл зупиняється сам. */
  let animationFrame = 0;
  function startAnimation() {
    if (animationFrame) return;
    const step = () => {
      paintCurrentWaveforms();
      animationFrame = playback.isPlaying() ? requestAnimationFrame(step) : 0;
    };
    animationFrame = requestAnimationFrame(step);
  }

  /**
   * Перемотування по хвилі: клік, перетягування пальцем або мишею, стрілки на клавіатурі.
   * getPieceIndex — який твір показує ця хвиля (у міні-програвача він змінюється).
   */
  function enableSeeking(wrapper, getPieceIndex) {
    const canvas = select("canvas", wrapper);
    const fractionAt = (event) => {
      const box = wrapper.getBoundingClientRect();
      return clamp((event.clientX - box.left) / box.width, 0, 1);
    };
    let dragging = false;

    wrapper.addEventListener("pointerdown", (event) => {
      const index = getPieceIndex();
      if (index < 0 || event.button !== PRIMARY_MOUSE_BUTTON) return;
      dragging = true;
      wrapper.setPointerCapture(event.pointerId);
      if (index === playback.pieceIndex) playback.seekToFraction(fractionAt(event));
      else playback.play(index, fractionAt(event));
    });
    wrapper.addEventListener("pointermove", (event) => {
      if (dragging) {
        playback.seekToFraction(fractionAt(event));
      } else if (event.pointerType === "mouse") {
        hoverFractions.set(canvas, fractionAt(event));
        paintAllWaveforms();
      }
    });
    const stopDragging = () => (dragging = false);
    wrapper.addEventListener("pointerup", stopDragging);
    wrapper.addEventListener("pointercancel", stopDragging);
    wrapper.addEventListener("pointerleave", () => {
      hoverFractions.delete(canvas);
      paintAllWaveforms();
    });

    wrapper.addEventListener("keydown", (event) => {
      const index = getPieceIndex();
      if (index < 0) return;
      const isCurrent = index === playback.pieceIndex;
      if (event.key === " " || event.key === "Enter") {
        playback.toggle(index);
      } else if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        // Стрілки на хвилі твору, який ще не грає, спершу вмикають саме його.
        if (!isCurrent) playback.play(index, 0);
        else playback.seekBySeconds(event.key === "ArrowRight" ? KEYBOARD_SEEK_STEP_SEC : -KEYBOARD_SEEK_STEP_SEC);
      } else {
        return;
      }
      event.preventDefault();
    });
  }

  // ---------- інтеграція з системою ----------

  /** Назва твору й обкладинка на екрані блокування та в системному віджеті відтворення. */
  function describeForOperatingSystem(piece) {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: piece.title,
      artist: pageData.artist || "",
      album: pageData.album || "",
      artwork: [{ src: pageData.cover, type: "image/webp" }],
    });
  }

  function enableSystemMediaKeys() {
    if (!("mediaSession" in navigator)) return;
    const handlers = {
      play: () => playback.play(playback.pieceIndex),
      pause: playback.pause,
      nexttrack: playback.playNext,
      previoustrack: playback.playPrevious,
      seekto: (details) => {
        const total = playback.duration();
        if (total) playback.seekToFraction(details.seekTime / total);
      },
    };
    for (const [action, handler] of Object.entries(handlers)) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // Цю дію браузер не підтримує — решта працює.
      }
    }
  }

  // ---------- підключення до сторінки ----------

  for (const row of rows) {
    row.playButton?.addEventListener("click", () => playback.toggle(row.pieceIndex));
    for (const button of row.modeButtons) {
      button.addEventListener("click", () => {
        if (playback.pieceIndex === row.pieceIndex) {
          playback.switchMode(button.dataset.mode);
        } else {
          playback.preferMode(button.dataset.mode); // інший твір: одразу вмикаємо його в обраному варіанті
          playback.play(row.pieceIndex);
        }
      });
    }
    if (row.waveform) enableSeeking(row.waveform, () => row.pieceIndex);
  }

  miniPlayer.playButton.addEventListener("click", () => playback.toggle(playback.pieceIndex));
  miniPlayer.modeButtons.forEach((button) => {
    button.addEventListener("click", () => playback.switchMode(button.dataset.mode));
  });
  miniPlayer.closeButton.addEventListener("click", closeMiniPlayer);
  enableSeeking(miniPlayer.waveform, () => playback.pieceIndex);

  // Кнопка «Слухати» на першому екрані: прокручує до першого твору із записом і вмикає його.
  const firstWithAudio = pieces.findIndex(playback.hasAudio);
  select("[data-listen]")?.addEventListener("click", (event) => {
    event.preventDefault();
    const row = rows.find((candidate) => candidate.pieceIndex === firstWithAudio);
    row?.element.scrollIntoView({ behavior: scrollBehavior, block: "center" });
    if (playback.pieceIndex !== firstWithAudio || !playback.isPlaying()) playback.play(firstWithAudio);
  });

  enableSystemMediaKeys();

  // Перший рендер хвиль — коли шрифти завантажені й розміри елементів остаточні;
  // далі перемальовуємо при зміні ширини вікна й коли хвиля з'являється на екрані.
  (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(paintAllWaveforms));
  addEventListener("resize", () => requestAnimationFrame(paintAllWaveforms));
  const visibilityObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) paintAllWaveforms();
  });
  for (const row of rows) {
    if (row.waveform) visibilityObserver.observe(row.waveform);
  }
}
