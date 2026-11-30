/**
 * Відтворення записів: стан і керування звуком, без жодного інтерфейсу.
 *
 * До кожного твору є два записи: «плюс» (повне звучання ансамблю) і «мінус» (супровід).
 * На сторінці два елементи <audio>, по одному на кожен запис поточного твору. Грає один із них;
 * коли слухач перемикає плюс ↔ мінус, другий запис стартує з тієї самої секунди —
 * так можна порівнювати звучання, не шукаючи місце заново.
 *
 * Кнопки, хвилі й міні-програвач живуть у player.js: він викликає методи звідси
 * і перемальовує інтерфейс, коли приходить сповіщення onChange.
 */
import { clamp } from "./dom.js";

const RESTART_INSTEAD_OF_PREVIOUS_AFTER_SEC = 4; // «назад» після 4-ї секунди = на початок цього ж твору
const SEEK_END_MARGIN_SEC = 0.05; // не перемотуємо рівно в кінець, щоб запис не завершився сам

/**
 * @param {Array<{title: string, duration: number|null, plus: string|null, minus: string|null}>} pieces
 * @param {{plus: HTMLAudioElement, minus: HTMLAudioElement}} audio
 * @param {{onChange: () => void, onPieceLoaded: (piece: object, index: number) => void}} listeners
 *        onChange — змінився стан (грає / пауза / інший запис); onPieceLoaded — завантажено інший твір
 */
export function createPlayback(pieces, audio, listeners) {
  /** Який твір завантажено (−1 — жоден) і який із двох записів активний. */
  const state = { pieceIndex: -1, mode: "plus" };

  /**
   * Лічильник змін твору й запису. Дії, відкладені до завантаження файла, запам'ятовують його значення
   * і не виконуються, якщо слухач за цей час уже перемкнув щось інше.
   */
  let generation = 0;

  const hasAudio = (piece) => Boolean(piece.plus || piece.minus);
  const currentPiece = () => pieces[state.pieceIndex];
  const activeAudio = () => audio[state.mode];
  const isPlaying = () => state.pieceIndex >= 0 && !activeAudio().paused;

  /** Тривалість запису: з самого файла, а поки він не завантажився — пораховану збирачем. */
  function duration() {
    const fromFile = activeAudio().duration;
    if (Number.isFinite(fromFile) && fromFile > 0) return fromFile;
    return currentPiece()?.duration || 0;
  }

  const currentTime = () => (state.pieceIndex >= 0 ? activeAudio().currentTime : 0);

  /** Відіграна частка запису, 0…1. */
  function progress() {
    const total = duration();
    return total ? currentTime() / total : 0;
  }

  /** Виконує дію, коли браузер знає тривалість файла (до цього перемотування неможливе). */
  function whenMetadataReady(element, action) {
    const expectedGeneration = generation;
    const runIfStillRelevant = () => {
      if (expectedGeneration === generation) action();
    };
    if (element.readyState >= HTMLMediaElement.HAVE_METADATA) runIfStillRelevant();
    else element.addEventListener("loadedmetadata", runIfStillRelevant, { once: true });
  }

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
    pause();
    generation += 1;
    state.pieceIndex = index;
    const piece = currentPiece();
    if (!piece[state.mode]) state.mode = piece.plus ? "plus" : "minus";
    setSource(audio.plus, piece.plus);
    setSource(audio.minus, piece.minus);
    listeners.onPieceLoaded(piece, index);
    listeners.onChange();
  }

  /** Вмикає твір; startFraction (0…1) — з якого місця, якщо не з поточного. */
  async function play(index, startFraction = null) {
    if (index !== state.pieceIndex) loadPiece(index);
    if (startFraction !== null) seekToFraction(startFraction);
    try {
      await activeAudio().play();
    } catch {
      // Браузер не дозволив почати без дії користувача — запис стартує з наступного натискання.
    }
  }

  function pause() {
    audio.plus.pause();
    audio.minus.pause();
  }

  function toggle(index) {
    if (index === state.pieceIndex && isPlaying()) pause();
    else play(index);
  }

  /** Перемотує обидва записи твору на однакову позицію, щоб перемикання плюс ↔ мінус лишалось синхронним. */
  function seekToFraction(fraction) {
    const total = duration();
    if (!total) return;
    const time = clamp(fraction * total, 0, total - SEEK_END_MARGIN_SEC);
    for (const element of Object.values(audio)) {
      if (element.getAttribute("src")) whenMetadataReady(element, () => (element.currentTime = time));
    }
    listeners.onChange();
  }

  /** Зсуває позицію на кілька секунд уперед (додатне число) або назад. */
  function seekBySeconds(seconds) {
    const total = duration();
    if (total) seekToFraction((currentTime() + seconds) / total);
  }

  /** Перемикає плюс ↔ мінус, продовжуючи з тієї самої секунди. */
  function switchMode(mode) {
    if (mode === state.mode) return;
    const piece = currentPiece();
    if (piece && !piece[mode]) return;
    if (!piece) {
      state.mode = mode; // ще нічого не грає — просто запам'ятовуємо вибір
      listeners.onChange();
      return;
    }

    const previous = activeAudio();
    const next = audio[mode];
    const time = previous.currentTime || 0;
    const wasPlaying = !previous.paused;
    generation += 1;
    state.mode = mode;

    whenMetadataReady(next, () => {
      next.currentTime = time;
      // Старий запис зупиняємо лише тоді, коли новий справді зазвучав, — без тиші між ними.
      if (wasPlaying)
        next.play().then(
          () => previous.pause(),
          () => previous.pause(),
        );
    });
    if (!wasPlaying) previous.pause();
    listeners.onChange();
  }

  function playNext() {
    for (let index = state.pieceIndex + 1; index < pieces.length; index++) {
      if (hasAudio(pieces[index])) return play(index, 0);
    }
    pause(); // це був останній твір
    seekToFraction(0);
  }

  function playPrevious() {
    if (currentTime() > RESTART_INSTEAD_OF_PREVIOUS_AFTER_SEC) return seekToFraction(0);
    for (let index = state.pieceIndex - 1; index >= 0; index--) {
      if (hasAudio(pieces[index])) return play(index, 0);
    }
    seekToFraction(0);
  }

  // Події самих елементів <audio>: зважаємо лише на той, що зараз активний.
  for (const element of Object.values(audio)) {
    const isActive = () => element === activeAudio();
    element.addEventListener("play", () => isActive() && listeners.onChange());
    element.addEventListener("pause", () => isActive() && listeners.onChange());
    element.addEventListener("ended", () => isActive() && playNext());
    element.addEventListener("loadedmetadata", () => listeners.onChange());
  }

  return {
    get pieceIndex() {
      return state.pieceIndex;
    },
    get mode() {
      return state.mode;
    },
    /** Запам'ятовує, який запис увімкнути першим у наступному творі (коли ще нічого не завантажено). */
    preferMode(mode) {
      state.mode = mode;
    },
    hasAudio,
    currentPiece,
    isPlaying,
    duration,
    currentTime,
    progress,
    play,
    pause,
    toggle,
    seekToFraction,
    seekBySeconds,
    switchMode,
    playNext,
    playPrevious,
  };
}
