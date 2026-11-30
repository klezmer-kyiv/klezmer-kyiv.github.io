/**
 * Малює «хвилю» запису на <canvas>: ряд вертикальних стовпчиків, висота яких — гучність.
 * Відіграна частина зафарбована акцентним кольором, решта — приглушена.
 */

const BAR_GAP_PX = 2;
const BAR_WIDTH_PX = 3;
const NARROW_BAR_WIDTH_PX = 2; // на вузькій хвилі стовпчики тонші
const NARROW_CANVAS_PX = 420;
const MIN_BAR_HEIGHT_PX = 2; // тишу теж видно — тонкою рискою
const MAX_PIXEL_RATIO = 2; // чіткість на екранах із високою щільністю, без зайвих витрат
const BAR_HEIGHT_SHARE = 0.96; // найгучніший стовпчик не впирається в край

const rootStyle = getComputedStyle(document.documentElement);
const PLAYED_COLOR = rootStyle.getPropertyValue("--accent").trim() || "#db7134";
const REMAINING_COLOR = "rgba(244, 239, 230, .2)";
const HOVER_COLOR = "rgba(244, 239, 230, .42)";

/**
 * @param {HTMLCanvasElement} canvas
 * @param {number[]} peaks     гучність відрізків запису, кожна 0…1 (рахує збирач, audio.py)
 * @param {number} progress    відіграна частка запису, 0…1
 * @param {number|null} hover  частка, над якою стоїть курсор (підсвічує, куди перемотає клік)
 */
export function drawWaveform(canvas, peaks, progress, hover = null) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height || !peaks) return;

  const context = prepareCanvas(canvas, width, height);
  const barWidth = width < NARROW_CANVAS_PX ? NARROW_BAR_WIDTH_PX : BAR_WIDTH_PX;
  const barCount = Math.max(8, Math.floor((width + BAR_GAP_PX) / (barWidth + BAR_GAP_PX)));

  for (let index = 0; index < barCount; index++) {
    const peak = peaks[Math.min(peaks.length - 1, Math.floor((index / barCount) * peaks.length))];
    const barHeight = Math.max(MIN_BAR_HEIGHT_PX, peak * height * BAR_HEIGHT_SHARE);
    const x = index * (barWidth + BAR_GAP_PX);
    const position = (x + barWidth / 2) / width;

    if (position <= progress) context.fillStyle = PLAYED_COLOR;
    else if (hover !== null && position <= hover) context.fillStyle = HOVER_COLOR;
    else context.fillStyle = REMAINING_COLOR;

    context.beginPath();
    const y = (height - barHeight) / 2;
    if (context.roundRect) context.roundRect(x, y, barWidth, barHeight, 1.5);
    else context.rect(x, y, barWidth, barHeight); // старі браузери без заокруглень
    context.fill();
  }
}

/** Підганяє роздільність полотна під розмір елемента й щільність екрана, очищає його. */
function prepareCanvas(canvas, width, height) {
  const pixelRatio = Math.min(MAX_PIXEL_RATIO, devicePixelRatio || 1);
  const pixelWidth = Math.round(width * pixelRatio);
  const pixelHeight = Math.round(height * pixelRatio);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext("2d");
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}
