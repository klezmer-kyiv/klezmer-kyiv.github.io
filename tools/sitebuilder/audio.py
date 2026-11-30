"""Записи творів: тривалість і «хвиля» (обвідна гучності) кожного mp3.

Хвиля малюється на сайті замість звичайної смуги прогресу. Рахувати її довго,
тому результат кешується за відбитком файла й перераховується лише для нових записів.
"""

import array
import json
import shutil
import subprocess
from pathlib import Path

from . import config
from .content import file_sha1

BYTES_PER_SAMPLE = 2  # ffmpeg віддає звук 16-бітними відліками


def _ffmpeg_executable() -> str:
    """Системний ffmpeg, а якщо його немає — той, що постачається з пакетом imageio-ffmpeg."""
    system_ffmpeg = shutil.which("ffmpeg")
    if system_ffmpeg:
        return system_ffmpeg
    import imageio_ffmpeg

    return imageio_ffmpeg.get_ffmpeg_exe()


def _decode_to_mono_samples(path: Path) -> array.array:
    """Розкодовує mp3 в моно з низькою частотою дискретизації — цього досить для обвідної."""
    command = [
        _ffmpeg_executable(), "-v", "error", "-i", str(path),
        "-ac", "1", "-ar", str(config.WAVEFORM_SAMPLE_RATE_HZ), "-f", "s16le", "-",
    ]  # fmt: skip
    raw = subprocess.run(command, capture_output=True, check=True).stdout
    samples = array.array("h")
    samples.frombytes(raw[: len(raw) // BYTES_PER_SAMPLE * BYTES_PER_SAMPLE])
    return samples


def _loudness_bars(samples: array.array, bar_count: int) -> list[float]:
    """Ділить запис на bar_count відрізків і рахує гучність кожного (0…1)."""
    segment_length = max(1, len(samples) // bar_count)
    loudness = []
    for index in range(bar_count):
        segment = samples[index * segment_length : (index + 1) * segment_length]
        mean_square = sum(sample * sample for sample in segment) / max(1, len(segment))
        loudness.append(mean_square**0.5)
    reference = sorted(loudness)[int(len(loudness) * config.WAVEFORM_REFERENCE_PERCENTILE)] or 1
    # Степінь 0.7 трохи піднімає тихі місця, щоб хвиля не виглядала порожньою.
    return [round(min(1.0, value / reference) ** 0.7, 3) for value in loudness]


def analyse(path: Path) -> dict:
    """Тривалість (секунди) і хвиля запису: {'duration': 212.95, 'peaks': [0.31, …]}."""
    config.CACHE_DIR.mkdir(exist_ok=True)
    # У назві файла кешу — налаштування хвилі: змінили їх у config.py — хвилі перерахуються.
    settings = f"v{config.WAVEFORM_CACHE_VERSION}-b{config.WAVEFORM_BAR_COUNT}-r{config.WAVEFORM_SAMPLE_RATE_HZ}"
    cache_file = config.CACHE_DIR / f"waveform-{settings}-{file_sha1(path)}.json"
    if cache_file.exists():
        return json.loads(cache_file.read_text(encoding="utf-8"))

    samples = _decode_to_mono_samples(path)
    result = {
        "duration": round(len(samples) / config.WAVEFORM_SAMPLE_RATE_HZ, 2),
        "peaks": _loudness_bars(samples, config.WAVEFORM_BAR_COUNT),
    }
    cache_file.write_text(json.dumps(result), encoding="utf-8")
    return result
