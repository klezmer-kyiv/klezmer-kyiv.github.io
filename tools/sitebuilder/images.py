"""Зображення з обкладинки: картина для першого екрана, мініатюра, картинка для соцмереж."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

from . import config

NEAR_BLACK = (28, 27, 26)  # колір затемнення на картинці для соцмереж (тло сайту)


def build_cover_images(cover_path: Path, output_dir: Path) -> dict:
    """Готує всі похідні зображення й повертає їхні адреси для шаблону.

    {'hero_large', 'hero_small', 'hero_srcset', 'cover', 'cover_width', 'cover_height',
     'social', 'social_width', 'social_height'}
    """
    images_dir = output_dir / "img"
    images_dir.mkdir(parents=True, exist_ok=True)
    cover = Image.open(cover_path).convert("RGB")
    painting = cover.crop((0, 0, cover.width, int(cover.height * config.COVER_PAINTING_HEIGHT_SHARE)))

    result = _save_hero_images(painting, images_dir)
    result.update(_save_cover_preview(cover, images_dir))
    result["social"] = _save_social_image(cover, painting, images_dir)
    result["social_width"], result["social_height"] = config.SOCIAL_IMAGE_SIZE_PX
    return result


def _save_hero_images(painting: Image.Image, images_dir: Path) -> dict:
    """Картина двох ширин: браузер сам обере потрібну за шириною екрана."""
    srcset = []
    urls = {}
    for width in sorted({min(painting.width, w) for w in config.HERO_WIDTHS_PX}, reverse=True):
        resized = _resize_to_width(painting, width)
        url = f"/img/hero-{width}.webp"
        resized.save(images_dir / f"hero-{width}.webp", "WEBP", quality=config.WEBP_QUALITY, method=6)
        srcset.append(f"{url} {width}w")
        urls[width] = url
    widths = sorted(urls, reverse=True)
    return {"hero_large": urls[widths[0]], "hero_small": urls[widths[-1]], "hero_srcset": ", ".join(srcset)}


def _save_cover_preview(cover: Image.Image, images_dir: Path) -> dict:
    """Обкладинка цілком — для блоку «Про збірку» й екрана блокування під час відтворення."""
    preview = _resize_to_width(cover, config.COVER_PREVIEW_WIDTH_PX)
    file_name = f"cover-{config.COVER_PREVIEW_WIDTH_PX}.webp"
    preview.save(images_dir / file_name, "WEBP", quality=config.WEBP_QUALITY, method=6)
    return {"cover": f"/img/{file_name}", "cover_width": preview.width, "cover_height": preview.height}


def _save_social_image(cover: Image.Image, painting: Image.Image, images_dir: Path) -> str:
    """Картинка 1200×630: розмита картина тлом, затемнення праворуч, обкладинка цілком поверх."""
    width, height = config.SOCIAL_IMAGE_SIZE_PX
    background = _resize_to_width(painting, width)
    top = max(0, (background.height - height) // 2)
    canvas = background.crop((0, top, width, top + height)).filter(
        ImageFilter.GaussianBlur(config.SOCIAL_BACKGROUND_BLUR_PX)
    )

    darkening = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(darkening)
    for x in range(width):  # що правіше, то темніше — щоб обкладинка читалась на тлі картини
        draw.line([(x, 0), (x, height)], fill=int(40 + 150 * (x / width) ** 1.4))
    canvas = Image.composite(Image.new("RGB", (width, height), NEAR_BLACK), canvas, darkening)

    cover_width = round(cover.width * config.SOCIAL_COVER_HEIGHT_PX / cover.height)
    small_cover = cover.resize((cover_width, config.SOCIAL_COVER_HEIGHT_PX), Image.LANCZOS)
    canvas.paste(
        small_cover,
        (width - cover_width - config.SOCIAL_COVER_RIGHT_MARGIN_PX, (height - config.SOCIAL_COVER_HEIGHT_PX) // 2),
    )
    canvas.save(images_dir / "og.jpg", "JPEG", quality=config.JPEG_QUALITY, optimize=True, progressive=True)
    return "/img/og.jpg"


def _resize_to_width(image: Image.Image, width: int) -> Image.Image:
    if width >= image.width:
        return image
    return image.resize((width, round(image.height * width / image.width)), Image.LANCZOS)
