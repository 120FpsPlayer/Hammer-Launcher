"""The lines of TikTok #22 and the choice of a take: every line is read a few times, a recogniser (Whisper, through sherpa-onnx) writes
down what it hears, the take that is heard right and is the liveliest wins.   python lines.py <tts model> <whisper folder> <out> [takes]"""
import sys, os, json, re, glob, difflib, unicodedata
import numpy as np, soundfile as sf, sherpa_onnx as so
from voice import load, say, pitch
LINES = {                      # id: (what is read, speed, what must be heard)
    'odpalamy': ('Dobra… odpalamy!', 1.05), 'tiktok': ('Jeszcze tylko chwila na Tik Toka.', 1.12), 'nuda': ('Nuda… nuda…', 1.0), 'czekaj': ('Czekaj, czekaj! Co to jest?!', 1.12),
    'przetestuje': ('Hammer Launcher? No dobra, przetestuję.', 1.1), 'profil': ('Profil… i link w bio.', 1.08), 'pobieram': ('Pobieram!', 1.05), 'kurde': ('O kurde! Ale to wygląda!', 1.08),
    'skrzydla': ('Skrzydła, peleryny… nawet własna!', 1.1), 'gramy': ('Dobra, gramy!', 1.08), 'serio': ('Nie no, serio?!', 1.05), 'zadarmo': ('I ten launcher jest za darmo?!', 1.08), 'link': ('Sam sprawdź! Link masz w bio.', 1.05) }
norm = lambda s: re.sub(r'[^a-z0-9 ]', '', unicodedata.normalize('NFD', s.lower().replace('ł', 'l')).encode('ascii', 'ignore').decode()).split()
def tidy(x, sr):
    e = np.convolve(np.abs(x), np.ones(400) / 400, 'same'); on = np.where(e > .012)[0]
    if len(on): x = x[max(0, on[0] - int(.03 * sr)):on[-1] + int(.10 * sr)]
    n = int(.008 * sr); x = x.copy(); x[:n] *= np.linspace(0, 1, n); x[-n * 4:] *= np.linspace(1, 0, n * 4); return x * (.7 / max(1e-6, np.abs(x).max()))
if __name__ == '__main__':
    d, w, out = sys.argv[1:4]; K = int(sys.argv[4]) if len(sys.argv) > 4 else 5; only = sys.argv[5:]; os.makedirs(out, exist_ok=True); t = load(d); g = lambda p: glob.glob(os.path.join(w, p))[0]
    r = so.OfflineRecognizer.from_whisper(encoder=g('*encoder*'), decoder=g('*decoder*'), tokens=g('*tokens*'), language='pl', num_threads=4); f = os.path.join(out, 'lines.json'); J = json.load(open(f)) if os.path.exists(f) else {}
    for k, (text, v) in LINES.items():
        if only and k not in only: continue
        best = None
        for i in range(K):
            x, sr = say(t, text, 5, v * (1, 1.04, .97)[i % 3], 18, i + 1); x = tidy(x, sr); s = r.create_stream(); s.accept_waveform(sr, np.concatenate([np.zeros(sr // 3, np.float32), x, np.zeros(sr // 2, np.float32)])); r.decode_stream(s); h = s.result.text; m = difflib.SequenceMatcher(None, ''.join(norm(text)), ''.join(norm(h))).ratio(); p = pitch(x, sr); live = np.log2(max(1, p[2]) / max(1, p[1])) if p[1] else 0; q = m * 3 + min(live, 1.2) * .5 + min(p[0], 190) / 400
            if best is None or q > best[0]: best = (q, x, sr, h.strip(), round(m, 2), [round(v_) for v_ in p])
        sf.write(f'{out}/{k}.wav', best[1], best[2]); J[k] = dict(text=text, heard=best[3], match=best[4], pitch=best[5], sec=round(len(best[1]) / best[2], 2)); print(k, J[k], flush=True); json.dump(J, open(f, 'w'), ensure_ascii=False, indent=1)
