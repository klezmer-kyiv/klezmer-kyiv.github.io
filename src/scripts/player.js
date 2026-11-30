/**
 * Програвач записів.
 *
 * До кожного твору є два записи: «плюс» (повне звучання ансамблю) і «мінус» (супровід).
 * На сторінці два елементи <audio>, по одному на кожен запис поточного твору. Грає один із них;
 * коли слухач перемикає плюс ↔ мінус, другий запис стартує з тієї самої секунди —
 * так можна порівнювати звучання, не шукаючи місце заново.
 *
 * Керування є у двох місцях і завжди показує однаковий стан:
 *   • рядок твору в розділі «Твори» (кнопка, перемикач, хвиля);
 *   • міні-програвач унизу екрана, що з'являється після першого відтворення.
 */
import { select, selectAll, formatTime, clamp, scrollBehavior } from "./dom.js";
import { drawWaveform } from "./waveform.js";

const RESTART_INSTEAD_OF_PREVIOUS_AFTER_SEC = 4; // «назад» після 4-ї секунди = на початок цього ж твору
const KEYBOARD_SEEK_STEP_SEC = 5;
const SEEK_END_MARGIN_SEC = 0.05; // не перемотуємо рівно в кінець, щоб запис не завершився сам
const MINI_PLAYER_HIDE_DELAY_MS = 600; // тривалість анімації зникнення в CSS

export function initPlayer(pageData) {
  const pieces = pageData.pieces;
  const strings = pageData.strings;
  const hasAudio = (piece) => Boolean(piece.plus || piece.minus);
  if (!pieces.some(hasAudio)) return;

  const audio = { plus: select("#audio-plus"), minus: select("#audio-minus") };
  const rows = selectAll(".pc[data-piece]");
  const miniPlayer = {
    root: select("#mini-player"),
    playButton: select("#mini-player [data-play]"),
    title: select("#mini-player [data-title]"),
    time: select("#mini-player [data-time]"),
    waveform: select("#mini-player [data-waveform]"),
    modeButtons: selectAll("#mini-player [data-mode]"),
    closeButton: select("#mini-player [data-close]"),
  };

  /** Стан програвача: який твір завантажено (−1 — жоден) і який із двох записів активний. */
  const state = { pieceIndex: -1, mode: "plus" };

  const currentPiece = () => pieces[state.pieceIndex];
  const activeAudio = () => audio[state.mode];
  const isPlaying = () => state.pieceIndex >= 0 && !activeAudio().paused;

  /** Тривалість запису: з самого файла, а поки він не завантажився — пораховану збирачем. */
  function duration() {
    const fromFile = activeAudio().duration;
    if (Number.isFinite(fromFile) && fromFile > 0) return fromFile;
    return currentPiece()?.duration || 0;
  }

  // ---------- завантаження й відтворення ----------

  function setSource(element, url) {
    if (!url) {
      element.removeAttribute("src");
      element.load();
    } else if (element.getAttribute("src") !== url) {
      element.src = url;
      element.preload = "auto";
    }
  }

  function loadPiece(index) {
    pauseAll();
    state.pieceIndex = index;
    const piece = currentPiece();
    if (!piece[state.mode]) state.mode = piece.plus ? "plus" : "minus";
    setSource(audio.plus, piece.plus);
    setSource(audio.minus, piece.minus);

    miniPlayer.title.textContent = `${String(index + 1).padStart(2, "0")} · ${piece.title}`;
    showMiniPlayer();
    describeForOperatingSystem(piece);
    updateControls();
  }

  async function play(index, startFraction = null) {
    if (index !== state.pieceIndex) loadPiece(index);
    if (startFraction !== null) seekToFraction(startFraction);
    try {
      await activeAudio().play();
    } catch {
      // Браузер не дозволив почати без дії користувача — запис стартує з наступного натискання.
    }
  }

  function pauseAll() {
    audio.plus.pause();
    audio.minus.pause();
  }

  function togglePlayback(index) {
    if (index === state.pieceIndex && isPlaying()) pauseAll();
    else play(index);
  }

  /** Перемотує обидва записи твору на однакову позицію (частка 0…1), щоб перемикання лишалось синхронним. */
  function seekToFraction(fraction) {
    const total = duration();
    if (!total) return;
    const time = clamp(fraction * total, 0, total - SEEK_END_MARGIN_SEC);
    for (const element of Object.values(audio)) {
      if (!element.getAttribute("src")) continue;
      if (element.readyState >= HTMLMediaElement.HAVE_METADATA) element.currentTime = time;
      else element.addEventListener("loadedmetadata", () => (element.currentTime = time), { once: true });
    }
    paintWaveforms();
  }

  /** Перемикає плюс ↔ мінус, продовжуючи з тієї самої секунди. */
  function switchMode(mode) {
    if (mode === state.mode) return;
    const piece = currentPiece();
    if (piece && !piece[mode]) return;
    if (!piece) {
      state.mode = mode;
      updateControls();
      return;
    }

    const previous = activeAudio();
    const next = audio[mode];
    const time = previous.currentTime || 0;
    const wasPlaying = !previous.paused;
    state.mode = mode;

    const continueOnNext = () => {
      next.currentTime = time;
      if (wasPlaying) {
        // Старий запис зупиняємо лише тоді, коли новий справді зазвучав, — без паузи між ними.
        next.play().then(
          () => previous.pause(),
          () => previous.pause(),
        );
      }
    };
    if (next.readyState >= HTMLMediaElement.HAVE_METADATA) continueOnNext();
    else next.addEventListener("loadedmetadata", continueOnNext, { once: true });
    if (!wasPlaying) previous.pause();
    updateControls();
  }

  function playNext() {
    for (let index = state.pieceIndex + 1; index < pieces.length; index++) {
      if (hasAudio(pieces[index])) return play(index, 0);
    }
    pauseAll(); // це був останній твір
    seekToFraction(0);
  }

  function playPrevious() {
    if (activeAudio().currentTime > RESTART_INSTEAD_OF_PREVIOUS_AFTER_SEC) return seekToFraction(0);
    for (let index = state.pieceIndex - 1; index >= 0; index--) {
      if (hasAudio(pieces[index])) return play(index, 0);
    }
    seekToFraction(0);
  }

  // ---------- відображення стану ----------

  /** Приводить усі кнопки й перемикачі у відповідність до стану програвача. */
  function updateControls() {
    const playing = isPlaying();

    rows.forEach((row, index) => {
      const isCurrent = index === state.pieceIndex;
      row.classList.toggle("is-current", isCurrent);
      const playButton = select("[data-play]", row);
      if (playButton) {
        const active = isCurrent && playing;
        playButton.classList.toggle("is-playing", active);
        playButton.setAttribute("aria-label", `${active ? strings.pause : strings.play}: ${pieces[index].title}`);
      }
      markActiveMode(selectAll("[data-mode]", row));
    });

    miniPlayer.playButton.classList.toggle("is-playing", playing);
    miniPlayer.playButton.setAttribute("aria-label", playing ? strings.pause : strings.play);
    markActiveMode(miniPlayer.modeButtons);
    const piece = currentPiece();
    miniPlayer.modeButtons.forEach((button) => (button.disabled = Boolean(piece) && !piece[button.dataset.mode]));

    if ("mediaSession" in navigator) navigator.mediaSession.playbackState = playing ? "playing" : "paused";
    paintWaveforms();
  }

  function markActiveMode(buttons) {
    buttons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.mode === state.mode)));
  }

  function showMiniPlayer() {
    if (!miniPlayer.root.hidden) return;
    miniPlayer.root.hidden = false;
    document.body.classList.add("has-mp");
    requestAnimationFrame(() => miniPlayer.root.classList.add("is-on"));
  }

  function hideMiniPlayer() {
    pauseAll();
    miniPlayer.root.classList.remove("is-on");
    document.body.classList.remove("has-mp");
    setTimeout(() => {
      if (!miniPlayer.root.classList.contains("is-on")) miniPlayer.root.hidden = true;
    }, MINI_PLAYER_HIDE_DELAY_MS);
  }

  // ---------- хвилі ----------

  /** Хвилі в рядках творів: полотно → індекс твору. Хвиля міні-програвача завжди показує поточний твір. */
  const rowWaveforms = rows
    .map((row, index) => ({ wrapper: select("[data-waveform]", row), pieceIndex: index }))
    .filter((item) => item.wrapper);
  const hoverFractions = new Map(); // полотно → позиція курсора над ним

  function paintWaveforms() {
    const total = duration();
    const progress = state.pieceIndex >= 0 && total ? activeAudio().currentTime / total : 0;

    for (const { wrapper, pieceIndex } of rowWaveforms) {
      const canvas = select("canvas", wrapper);
      const rowProgress = pieceIndex === state.pieceIndex ? progress : 0;
      drawWaveform(canvas, pieces[pieceIndex].peaks, rowProgress, hoverFractions.get(canvas) ?? null);
      wrapper.setAttribute("aria-valuenow", String(Math.round(rowProgress * 100)));
    }

    if (state.pieceIndex >= 0) {
      const canvas = select("canvas", miniPlayer.waveform);
      drawWaveform(canvas, currentPiece().peaks, progress, hoverFractions.get(canvas) ?? null);
      miniPlayer.waveform.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
      miniPlayer.time.textContent = `${formatTime(activeAudio().currentTime)} / ${formatTime(total)}`;
    }
  }

  /** Поки запис грає, перемальовуємо хвилі кожен кадр; на паузі цикл зупиняється сам. */
  let animationFrame = 0;
  function animate() {
    paintWaveforms();
    animationFrame = isPlaying() ? requestAnimationFrame(animate) : 0;
  }

  /** Перемотування по хвилі: клік, перетягування пальцем або мишею, стрілки на клавіатурі. */
  function enableSeeking(wrapper, getPieceIndex) {
    const canvas = select("canvas", wrapper);
    const fractionAt = (event) => {
      const box = wrapper.getBoundingClientRect();
      return clamp((event.clientX - box.left) / box.width, 0, 1);
    };
    let dragging = false;

    wrapper.addEventListener("pointerdown", (event) => {
      const index = getPieceIndex();
      if (index < 0) return;
      dragging = true;
      wrapper.setPointerCapture(event.pointerId);
      if (index !== state.pieceIndex) play(index, fractionAt(event));
      else seekToFraction(fractionAt(event));
    });
    wrapper.addEventListener("pointermove", (event) => {
      if (dragging) {
        seekToFraction(fractionAt(event));
      } else if (event.pointerType === "mouse") {
        hoverFractions.set(canvas, fractionAt(event));
        paintWaveforms();
      }
    });
    const stopDragging = () => (dragging = false);
    wrapper.addEventListener("pointerup", stopDragging);
    wrapper.addEventListener("pointercancel", stopDragging);
    wrapper.addEventListener("pointerleave", () => {
      hoverFractions.delete(canvas);
      paintWaveforms();
    });

    wrapper.addEventListener("keydown", (event) => {
      const total = duration();
      if (state.pieceIndex < 0 || !total) return;
      const step = KEYBOARD_SEEK_STEP_SEC / total;
      const position = activeAudio().currentTime / total;
      if (event.key === "ArrowRight") seekToFraction(position + step);
      else if (event.key === "ArrowLeft") seekToFraction(position - step);
      else if (event.key === " " || event.key === "Enter") togglePlayback(state.pieceIndex);
      else return;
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
      play: () => play(state.pieceIndex),
      pause: pauseAll,
      nexttrack: playNext,
      previoustrack: playPrevious,
      seekto: (details) => {
        const total = duration();
        if (total) seekToFraction(details.seekTime / total);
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

  for (const element of Object.values(audio)) {
    const isActive = () => element === activeAudio();
    element.addEventListener("play", () => {
      if (!isActive()) return;
      updateControls();
      if (!animationFrame) animationFrame = requestAnimationFrame(animate);
    });
    element.addEventListener("pause", () => isActive() && updateControls());
    element.addEventListener("ended", () => isActive() && playNext());
    element.addEventListener("loadedmetadata", paintWaveforms);
  }

  rows.forEach((row, index) => {
    select("[data-play]", row)?.addEventListener("click", () => togglePlayback(index));
    for (const button of selectAll("[data-mode]", row)) {
      button.addEventListener("click", () => {
        if (state.pieceIndex === index) {
          switchMode(button.dataset.mode);
        } else {
          state.mode = button.dataset.mode; // інший твір: одразу вмикаємо його в обраному варіанті
          play(index);
        }
      });
    }
  });
  for (const { wrapper, pieceIndex } of rowWaveforms) enableSeeking(wrapper, () => pieceIndex);

  miniPlayer.playButton.addEventListener("click", () => togglePlayback(state.pieceIndex));
  miniPlayer.modeButtons.forEach((button) => button.addEventListener("click", () => switchMode(button.dataset.mode)));
  miniPlayer.closeButton.addEventListener("click", hideMiniPlayer);
  enableSeeking(miniPlayer.waveform, () => state.pieceIndex);

  // Кнопка «Слухати» на першому екрані: прокручує до першого твору із записом і вмикає його.
  const firstWithAudio = pieces.findIndex(hasAudio);
  select("[data-listen]")?.addEventListener("click", (event) => {
    event.preventDefault();
    rows[firstWithAudio]?.scrollIntoView({ behavior: scrollBehavior, block: "center" });
    if (state.pieceIndex !== firstWithAudio || !isPlaying()) play(firstWithAudio);
  });

  enableSystemMediaKeys();

  // Перший рендер хвиль — коли шрифти завантажені й розміри елементів остаточні;
  // далі перемальовуємо при зміні ширини вікна й коли хвиля з'являється на екрані.
  (document.fonts?.ready ?? Promise.resolve()).then(() => requestAnimationFrame(paintWaveforms));
  addEventListener("resize", () => requestAnimationFrame(paintWaveforms));
  const visibilityObserver = new IntersectionObserver((entries) => {
    if (entries.some((entry) => entry.isIntersecting)) paintWaveforms();
  });
  rowWaveforms.forEach(({ wrapper }) => visibilityObserver.observe(wrapper));
}
