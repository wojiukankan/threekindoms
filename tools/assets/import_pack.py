"""Install the original release zip using the current checkout's destination paths."""
from pathlib import Path
from shutil import copyfileobj
import sys
from zipfile import ZipFile

root = Path(__file__).resolve().parents[2]
# Release archives include a list of the same files under their original names.
# Multiple identical files can share a digest, so no path translation is needed.
with ZipFile(sys.argv[1]) as pack:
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
