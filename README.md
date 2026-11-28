# Клезмерська музика в сучасному Києві

Сайт нотної збірки: https://klezmer.pp.ua (укр) · https://klezmer.pp.ua/en/ (англ)

- Зміст — `content/site.yml` (тексти) і `content/collection.yml` (твори, PDF, партії, mp3). Редагується в адмінці Pages CMS.
- Файли — `media/`.
- Збірка — `tools/build.py` (GitHub Actions на кожну зміну в `main`).

Локально: `uv run --with-requirements requirements.txt python tools/build.py` → `_site/`.
