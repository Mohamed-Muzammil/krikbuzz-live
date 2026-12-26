"""Step 3: cut the silent ends, make every line equally loud, and save small MP3 files.
Usage: python tools/voice/to_mp3.py <wav folder> apps/web/public/voice     (needs numpy and soundfile)
Also writes list.json: the sounds that exist in every voice."""
import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf

wavs, out = Path(sys.argv[1]), Path(sys.argv[2])
LOUDNESS = 0.11
names = []
for folder in sorted(p for p in wavs.iterdir() if p.is_dir()):
    (out / folder.name).mkdir(parents=True, exist_ok=True)
    seconds = size = 0
    for wav in folder.glob("*.wav"):
        mp3 = out / folder.name / f"{wav.stem}.mp3"
        if not mp3.exists():
            y, rate = sf.read(wav, dtype="float32")
            loud = np.flatnonzero(abs(y) > 0.02 * abs(y).max())
            if len(loud) == 0:
                raise SystemExit(f"{wav} is silent")
            y = y[max(0, loud[0] - int(0.03 * rate)) : loud[-1] + int(0.1 * rate)]
            y = y * min(LOUDNESS / np.sqrt(np.mean(y**2)), 0.95 / abs(y).max())
            sf.write(mp3, y, rate, format="MP3", subtype="MPEG_LAYER_III", bitrate_mode="CONSTANT", compression_level=0.8)
        info = sf.info(mp3)
        seconds += info.duration
        size += mp3.stat().st_size
    names.append({p.stem for p in (out / folder.name).glob("*.mp3")})
    print(f"{folder.name}: {len(names[-1])} sounds, {seconds / 60:.1f} min, {size / 1e6:.1f} MB, {size * 8 / 1000 / max(seconds, 1):.0f} kbit/s")
(out / "list.json").write_text(json.dumps(sorted(set.intersection(*names))), encoding="utf-8")
