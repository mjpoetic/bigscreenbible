"""Recognize a local track and collect pause intervals. Audio stays on disk locally."""
import argparse
import json
import subprocess
from pathlib import Path

import numpy as np
import sherpa_onnx


def transcribe(path, model):
    words, gaps = [], []
    base = 0
    samples = np.array([], dtype=np.int16)
    command = ["ffmpeg", "-loglevel", "error", "-i", str(path), "-ar", "16000", "-ac", "1", "-f", "s16le", "-"]
    with subprocess.Popen(command, stdout=subprocess.PIPE) as proc:
        while True:
            data = proc.stdout.read(16000 * 2 * 40)
            samples = np.concatenate([samples, np.frombuffer(data, np.int16)])
            if not len(samples):
                break
            # Feed roughly 40 seconds at a time. Split at a quiet point
            # near the end of each window so words do not straddle chunks.
            length = len(samples) // 160
            amplitude = np.max(np.abs(samples[:160*length].reshape(-1, 160)), axis=1)
            edges = np.where(np.diff(np.r_[0, (amplitude < 300).astype(int), 0]))[0].reshape(-1, 2)
            cut = len(samples)
            if data:
                candidates = [(i, j) for i, j in edges if i > length - 700]
                i, j = max(candidates, key=lambda pair: pair[1]-pair[0], default=(length-100, length-100))
                cut = (i+j)*80
            for i, j in edges:
                if j-i >= 20 and i*160 < cut:
                    gaps.append([round(base+i*.01, 3), round(base+j*.01, 3)])
            stream = model.create_stream()
            stream.accept_waveform(16000, samples[:cut].astype(np.float32)/32768)
            model.decode_stream(stream)
            result = stream.result
            for token, t in zip(result.tokens, result.timestamps):
                if token.startswith(" ") or not words:
                    words.append([round(base+t, 3), token.strip()])
                else:
                    words[-1][1] += token
            base += cut / 16000
            samples = samples[cut:]
        if proc.wait():
            raise RuntimeError(f"Failed to decode {path}")
    return [base, words, gaps]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("model", type=Path)
    parser.add_argument("tracks", type=Path, nargs="+")
    args = parser.parse_args()
    recognizer = sherpa_onnx.OfflineRecognizer.from_nemo_ctc(
        model=str(args.model / "model.int8.onnx"),
        tokens=str(args.model / "tokens.txt"), num_threads=1)
    for track in args.tracks:
        output = track.with_name(track.stem.removesuffix("_kjv_64kb") + ".json")
        if not output.exists():
            result = transcribe(track, recognizer)
            temp = output.with_suffix(".tmp")
            temp.write_text(json.dumps(result))
            temp.replace(output)
