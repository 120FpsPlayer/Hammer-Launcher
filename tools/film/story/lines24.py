"""The lines of TikToks #27 – #29 (three stories in 3D), made like those of #22 (lines.py): read a few times, a recogniser writes down what it
hears, the liveliest take that was heard right wins.   python lines24.py <tts model> <whisper folder> <out> [takes] [line …]
Who speaks: the boy (the program's own ready voice no. 5) and, in #28, his mum behind the door (ready voice no. MUM) – nobody is imitated."""
import sys, os, json, difflib, glob
import numpy as np, soundfile as sf, sherpa_onnx as so
from voice import load, say, pitch
from lines import norm, tidy
MUM = 3
LINES = {                                                # id: (what is read, speed, voice)
    'wgra': ('Jeszcze tylko jedna gra.', 1.1, 5), 'wcojest': ('Ej! Co się dzieje?!', 1.1, 5), 'wciaga': ('Wciąga mnie! Pomocy!', 1.08, 5), 'wgdzie': ('Yyy… gdzie ja jestem?', 1.02, 5),
    'wskrzydla': ('Czekaj… ja mam skrzydła?!', 1.08, 5), 'wjazda': ('Ale jazda!', .98, 5), 'wmamo': ('Mamo! Nie czekaj z obiadem!', 1.08, 5),
    'pjeden': ('Jeszcze tylko jeden poziom…', 1.05, 5), 'mspisz': ('Śpisz już?!', 1.0, MUM), 'pspie': ('Taaak… już śpię.', .98, 5), 'mnapewno': ('Na pewno?', 1.0, MUM), 'pjest': ('Jest! Poziom trzydziesty!', 1.08, 5), 'mslysze': ('Słyszę cię!', 1.02, MUM), 'pups': ('Ups.', 1.0, 5),
    'krusz': ('No weź! Rusz się!', 1.08, 5), 'konie': ('O nie! Nie, nie, nie!', 1.15, 5), 'kwracaj': ('Wracaj tu!', 1.08, 5), 'kklik': ('Dobra. Jedno kliknięcie.', 1.05, 5), 'kplynnie': ('Wow! Ale płynnie!', 1.05, 5), 'klink': ('Twój komp też tak wyje? Link masz w bio.', 1.08, 5)}
if __name__ == '__main__':
    d, w, out = sys.argv[1:4]; K = int(sys.argv[4]) if len(sys.argv) > 4 else 5; only = sys.argv[5:]; os.makedirs(out, exist_ok=True); t = load(d); g = lambda p: glob.glob(os.path.join(w, p))[0]
    r = so.OfflineRecognizer.from_whisper(encoder=g('*encoder*'), decoder=g('*decoder*'), tokens=g('*tokens*'), language='pl', num_threads=4); f = os.path.join(out, 'lines.json'); J = json.load(open(f)) if os.path.exists(f) else {}
    for k, (text, v, sid) in LINES.items():
        if only and k not in only: continue
        best = None
        for i in range(K):
            x, sr = say(t, text, sid, v * (1, 1.04, .97)[i % 3], 18, i + 1); x = tidy(x, sr); s = r.create_stream(); s.accept_waveform(sr, np.concatenate([np.zeros(sr // 3, np.float32), x, np.zeros(sr // 2, np.float32)])); r.decode_stream(s); h = s.result.text
            m = difflib.SequenceMatcher(None, ''.join(norm(text)), ''.join(norm(h))).ratio(); p = pitch(x, sr); live = np.log2(max(1, p[2]) / max(1, p[1])) if p[1] else 0; q = m * 3 + min(live, 1.2) * .5 + min(p[0], 190) / 400
            if best is None or q > best[0]: best = (q, x, sr, h.strip(), round(m, 2), [round(v_) for v_ in p])
        sf.write(f'{out}/{k}.wav', best[1], best[2]); J[k] = dict(text=text, who='mum' if sid == MUM else 'boy', heard=best[3], match=best[4], pitch=best[5], sec=round(len(best[1]) / best[2], 2)); print(k, J[k], flush=True); json.dump(J, open(f, 'w'), ensure_ascii=False, indent=1)
