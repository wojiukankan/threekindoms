"""Install the base assets or campaign art from a release ZIP."""
from hashlib import sha256
from pathlib import Path
from shutil import copyfileobj
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
art_lists = ('JAPAN-SENGOKU.sha256', 'ZHANGUO.sha256')


def install_art(pack, art_list):
    # Only the checkout selects destinations. Check every image before replacing any.
    images = {}
    for line in (root / art_list).read_text().splitlines():
        digest, name = line.split('  ', 1)
        data = pack.read(name)
        if sha256(data).hexdigest() != digest:
            raise ValueError(f'SHA-256 mismatch: {name}')
        images[name] = data
    for name, data in images.items():
        dest = root / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(data)
    print(f'Imported {len(images)} {art_list} images')


# Release archives include a list of the same files under their original names.
# Multiple identical files can share a digest, so no path translation is needed.
with ZipFile(sys.argv[1]) as pack:
    for art_list in art_lists:
        if art_list in pack.namelist():
            install_art(pack, art_list)
            sys.exit(0)
    sources = dict(line.split('  ', 1) for line in pack.read('ASSETS.sha256').decode().splitlines())
    for line in (root / 'ASSETS.sha256').read_text().splitlines():
        digest, name = line.split('  ', 1)
        # Older releases predate the optional city-free test-map backgrounds.
        if digest not in sources and name.startswith('assets/maps/sandtable/flat/terrain/'):
            continue
        dest = root / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        with pack.open(sources[digest]) as src, dest.open('wb') as out:
            copyfileobj(src, out)
