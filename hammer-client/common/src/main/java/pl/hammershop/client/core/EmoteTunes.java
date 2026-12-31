package pl.hammershop.client.core;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * What one hears when somebody plays an emote: short tunes of our own, played on the game's note blocks – a riff for the guitar, a fanfare for the
 * trumpet, the very drum the stick comes down on, a song for „Kapela” in which everybody plays their own part. Only for one's own ears, at
 * the place of who plays; nothing is sent anywhere. Written as rows of notes (0 … 24 as on a note block, „.” rests, „+” together), each on its
 * emote's own beat, so what is heard is what is seen.
 */
public final class EmoteTunes {
    /** The instruments, in the order of {@link FxHub.Sounds#NOTES}. */
    static final int HARP = 0, BASS = 1, SNARE = 2, HAT = 3, DRUM = 4, BELL = 5, FLUTE = 6, CHIME = 7, GUITAR = 8, XYLO = 9, IRON = 10, COW = 11, DIDGERI = 12, BIT = 13, BANJO = 14, PLING = 15;
    /** One note: when (seconds into the emote), which instrument, how high (0 … 24), how loud (0 … 1); `role`: who of a group plays it (−1: whoever began). */
    public record Note(float t, int instrument, int pitch, float volume, int role) {
    }

    private static final Map<String, Note[]> TUNES = new HashMap<>();
    private static List<Note> row;

    static {
        write();
    }

    private EmoteTunes() {
    }

    /** The notes of an emote in order; none for one without a tune. */
    public static Note[] of(String emote) {
        return TUNES.getOrDefault(emote, new Note[0]);
    }

    /** How fast the game plays a note block's sound for this pitch. */
    public static float speed(int pitch) {
        return (float) Math.pow(2, (pitch - 12) / 12.0);
    }

    /** One game tick: plays what begins between `before` and `t` (seconds into the emote) at a place. */
    public static void play(String emote, float before, float t, int role, float volume, double x, double y, double z) {
        if (FxHub.sounds == null || volume <= 0) return;
        for (Note n : of(emote)) {
            if (n.t > t) break;
            if (n.t <= before || (n.role >= 0 ? n.role != role : role != 0)) continue;
            FxHub.sounds.play(FxHub.Sounds.NOTES + n.instrument, x, y + 1.2, z, n.volume * volume, speed(n.pitch));
        }
    }

    // ───────────── writing them down ─────────────

    private static void tune(String emote, Runnable notes) {
        row = new ArrayList<>();
        notes.run();
        Note[] all = row.toArray(new Note[0]);
        Arrays.sort(all, java.util.Comparator.comparingDouble(Note::t));
        TUNES.put(emote, all);
    }

    private static void play(int instrument, float volume, float from, float step, String notes) {
        play(-1, instrument, volume, from, step, notes);
    }

    private static void play(int role, int instrument, float volume, float from, float step, String notes) {
        float t = from;
        for (String one : notes.replace("|", " ").trim().split("\\s+")) {
            if (!one.equals(".")) for (String n : one.split("\\+")) row.add(new Note(t, instrument, Integer.parseInt(n), volume, role));
            t += step;
        }
    }

    /** The same row `times` over. */
    private static String again(int times, String notes) {
        return (notes + " ").repeat(times);
    }

    /** A plain dance beat: the big drum on every beat, a clap on every other, a hat between. */
    private static void beat(float from, float beat, int beats, float volume) {
        for (int i = 0; i < beats; i++) {
            play(DRUM, volume, from + i * beat, 1, "6");
            play(HAT, volume * 0.45f, from + (i + 0.5f) * beat, 1, "18");
            if (i % 2 == 1) play(SNARE, volume * 0.6f, from + i * beat, 1, "14");
        }
    }

    private static void write() {
        float loud = 0.8f, mid = 0.55f, soft = 0.35f;
        tune("nod", () -> play(PLING, mid, 0.34f, 0.14f, "12 19 . . . . 24"));
        tune("headshake", () -> play(BASS, loud, 0.3f, 0.27f, "12 10 7 3"));
        tune("shrug", () -> play(XYLO, mid, 0.3f, 0.11f, "8 12 10 15 . . 13 17"));
        tune("wave", () -> {
            play(HARP, mid, 0.2f, 0.12f, "6 10 13 18 22 18 13 10 6 10 13 18 22");
            play(CHIME, soft, 0.8f, 0.52f, "18 22 25");
        });
        tune("dance", () -> {
            float b = 1 / Emotes.DANCE_BEAT;
            beat(0, b, 11, mid);
            play(BASS, loud, 0, b / 2, "6 . 18 6 . 6 18 . 4 . 16 4 . 4 16 . 1 . 13 1 6");
            play(PLING, soft, b * 2, b / 2, "18 21 23 . 21 18 . 16 18 . 23 25 . 23 21 18");
        });
        tune("clap", () -> {
            for (int i = 0; i < Emotes.CLAP_COUNT; i++) play(SNARE, mid + 0.05f * i, Emotes.CLAP_FIRST + i / Emotes.CLAP_RATE, 1, "20");
            play(CHIME, soft, Emotes.CLAP_FIRST + 6 / Emotes.CLAP_RATE, 0.07f, "12 16 19 24");
        });
        tune("cheer", () -> {
            play(BIT, soft, 0.2f, 0.13f, "6 10 13 18 . 13 18 22 . . 18 22");
            play(CHIME, mid, 1.25f, 0.09f, "13 18 22 25");
            play(DRUM, loud, 0.54f, 0.71f, "6 6");
        });
        tune("bow", () -> {
            play(HARP, mid, 0.4f, 0.3f, "13 10 6 1+13");
            play(HARP, soft, 1.6f, 0.06f, "6 10 13 18 22");
        });
        tune("facepalm", () -> play(DIDGERI, loud, 0.5f, 0.42f, "15 14 13 11"));
        tune("point", () -> {
            play(BIT, soft, 0.35f, 0.1f, "3 5 7 8 10 12 14");
            play(PLING, loud, Emotes.POINT_AT, 1, "12+19+24");
        });
        tune("dab", () -> {
            play(DRUM, loud, 0.42f, 1, "4");
            play(PLING, mid, 0.42f, 0.1f, "6+13+18 . . 18 22 25");
        });
        tune("floss", () -> {
            beat(0.2f, 0.4f, 9, mid);
            play(BASS, loud, 0.2f, 0.2f, "3 3 . 15 3 . 1 13 | 6 6 . 18 6 . 8 20 | 3");
            play(BIT, soft, 0.6f, 0.2f, "15 18 20 . 22 20 18 . 15 18 20 . 25 22 20");
        });
        tune("robot", () -> {
            float b = 1 / Emotes.ROBOT_RATE;
            play(BIT, mid, b * 0.3f, b, "6 18 9 21 3 15 11 23 6");
            play(HAT, soft, b * 0.3f, b / 2, again(8, "10 20"));
        });
        tune("guitar", () -> {
            play(GUITAR, loud, BandEmotes.GUITAR_FIRST, 0.2f, "10+17 . 10+17 13+20 . 15+22 | 10+17");
            play(BASS, loud, BandEmotes.GUITAR_FIRST, 0.2f, "10 . 10 13 . 15 10");
            for (int i = 1; i <= 4; i++) play(DRUM, mid, i * 0.4f, 0.2f, "6 .");
            play(SNARE, mid, 0.8f, 0.8f, "14 14");
            play(GUITAR, 1, BandEmotes.GUITAR_MILL_HIT, 1, "10+17+22");
            play(DRUM, 1, BandEmotes.GUITAR_MILL_HIT, 1, "2");
            play(GUITAR, mid, BandEmotes.GUITAR_SOLO_FROM + 0.1f, 0.09f, "15 17 20 22 20 17 20 22 24 22 20 22");
            play(GUITAR, 1, BandEmotes.GUITAR_LAND, 1, "10+17+22");
            play(DRUM, 1, BandEmotes.GUITAR_LAND, 1, "2");
        });
        tune("zombie", () -> {
            play(DIDGERI, loud, 0.3f, 1.05f, "4 3 5 2");
            play(IRON, soft, 0.8f, 0.52f, "3 . 4 . 3 2");
        });
        tune("salute", () -> {
            play(SNARE, soft, 0.3f, 0.07f, "14 14 14 14 14 14 14");
            play(BIT, soft, Emotes.SALUTE_CLICK, 0.17f, "13 13 18 . 22 . 25");
            play(SNARE, loud, Emotes.SALUTE_CLICK, 1, "10");
        });
        tune("tpose", () -> play(BIT, mid, 0.4f, 0.14f, "6 13 18 6 13 18 5 12 17 5 12 17 3 10 15 18"));
        tune("laugh", () -> {
            play(XYLO, mid, 0.3f, 0.11f, "18 15 18 15 . 20 16 20 16 . 22");
            play(DIDGERI, loud, Emotes.LAUGH_FALL, 1, "6");
            play(XYLO, soft, 1.95f, 0.1f, "22 18 22 18 20 16 20");
        });
        tune("cry", () -> play(FLUTE, mid, 0.4f, 0.4f, "17 15 13 12 . 10 8"));
        tune("kick", () -> {
            play(DRUM, 1, Emotes.KICK_HITS[0], 1.16f, "8 3");
            play(SNARE, mid, Emotes.KICK_HITS[1], 1, "18");
        });
        tune("think", () -> {
            play(XYLO, soft, 0.4f, 0.24f, "8 11 8 13 8 11 15 .");
            play(BELL, loud, Emotes.THINK_IDEA, 0.08f, "12 19 24");
        });
        tune("boxing", () -> {
            play(BELL, mid, 0.12f, 0.12f, "18 18");
            for (float at : Emotes.PUNCH_AT) play(DRUM, 1, at, 1, "9");
            play(BELL, loud, 2.5f, 0.12f, "18 18 18");
        });
        tune("jacks", () -> {
            beat(Emotes.JACKS_FIRST, Emotes.JACKS_EACH / 2, 8, mid);
            play(PLING, soft, Emotes.JACKS_FIRST, Emotes.JACKS_EACH / 2, "6 13 8 15 10 17 11 18");
        });
        tune("chicken", () -> {
            play(BANJO, mid, 0.25f, 0.167f, "13 13 15 17 . 13 17 15 . 8 13 13 15 17 13 . 12");
            play(BASS, mid, 0.25f, 0.333f, "1 8 1 8 1 8 3 8");
            play(BIT, soft, Emotes.CHICKEN_CROW - 0.1f, 0.1f, "18 22 25 22");
        });
        tune("backflip", () -> {
            play(CHIME, soft, Emotes.FLIP_OFF, 0.07f, "6 8 11 13 15 18 20 23 24");
            play(DRUM, 1, Emotes.FLIP_LAND, 1, "3");
            play(PLING, mid, 1.85f, 0.1f, "13 18 22 25");
        });
        tune("breakdance", () -> {
            beat(0.5f, 0.5f, 7, loud);
            play(BASS, loud, 0.5f, 0.25f, "4 . 4 16 . 4 7 . 4 . 4 16 . 9 7");
            play(SNARE, soft, 0.5f, 0.125f, again(6, ". . 20 .") + "20 20");
            play(PLING, loud, Emotes.FREEZE, 1, "4+11+16");
        });
        tune("hero", () -> {
            play(CHIME, soft, Emotes.HERO_OFF, 0.09f, "8 12 15 20");
            play(BASS, 1, Emotes.HERO_LAND, 1, "1");
            play(BIT, soft, 2.7f, 0.15f, "8 15 20 24");
        });
        tune("meditate", () -> {
            play(CHIME, soft, 0.6f, 0.65f, "10 17 13 20 15 22");
            play(FLUTE, soft, 0.6f, 1.3f, "5 8 10");
        });
        tune("dj", () -> {
            float b = 1 / Emotes.DJ_BEAT, drop = Emotes.DJ_DROP * b;
            beat(0, b, 7, mid);
            play(SNARE, mid, b * 7, b / 8, "8 9 10 11 12 13 14 16 18 20 22 24");
            beat(drop, b / 1.0f, 3, 1);
            play(BASS, loud, 0, b / 2, "6 . 6 18 . 6 9 . 4 . 4 16 . 11");
            play(BASS, 1, drop, b / 4, "6 6 18 6 9 6 18 21 4 4 16 4");
            play(BIT, soft, drop, b / 4, "18 . 21 18 . 23 25 . 23 21 18 .");
        });
        tune("rich", () -> play(BELL, soft, Emotes.COIN_THROW, 0.07f, "12 16 19 24 19 24 16 19 24 12 24"));
        tune("trophy", () -> {
            play(BIT, mid, Emotes.CUP_FROM, 0.16f, "8 8 8 13 . . 11 . 13 . . 15 . 17");
            play(HARP, mid, Emotes.CUP_FROM, 0.16f, "1+8 . . 5+13 . . 3 . 5+13 . . 8 . 10+17");
            play(CHIME, soft, 3.1f, 0.08f, "13 17 20 24");
        });
        tune("magic", () -> {
            play(CHIME, soft, 0.4f, 0.07f, "4 6 8 10 12 14 16 18");
            play(CHIME, mid, Emotes.HAT_FROM, 0.08f, "18 22 25");
            play(IRON, soft, 1.3f, 0.26f, "10 12 14 16");
            play(BELL, mid, Emotes.RABBIT, 0.09f, "12 16 19 24 19 24");
        });
        tune("trumpet", () -> {
            for (int i = 0; i < 3; i++) play(BIT, loud, BandEmotes.TRUMPET_BLASTS[i], 0.15f, i == 0 ? "8 8" : i == 1 ? "13 13" : "17 17");
            for (int i = 0; i < 3; i++) play(HARP, soft, BandEmotes.TRUMPET_BLASTS[i], 1, i == 0 ? "1+5" : i == 1 ? "5+8" : "8+13");
            play(BIT, mid, BandEmotes.TRUMPET_RUN_FROM, BandEmotes.BEAT / 4, "13 15 17 18 20 18 17 15");
            play(BIT, loud, BandEmotes.TRUMPET_HIGH_FROM, 0.12f, "24 24 24 24 24");
            play(FLUTE, mid, BandEmotes.TRUMPET_HIGH_FROM, 0.36f, "20 20");
            play(DRUM, loud, 0, BandEmotes.BEAT, ". . 6 6 6 6 6 6 .");
        });
        tune("drums", () -> {
            for (float at : BandEmotes.DRUM_CLICKS) play(HAT, loud, at, 1, "24");
            strokes(BandEmotes.DRUM_HITS, -1);
        });
        tune("s2skate", () -> {
            play(CHIME, soft, 0.4f, 0.3f, "13 17 20 17 13 17 11 15 18 15");
            play(CHIME, mid, Emotes.SKATE_LAND, 0.09f, "13 17 20 25");
        });
        tune("s3swim", () -> play(IRON, soft, 0.7f, 0.33f, "8 12 15 20 15 12 10 13 17 22"));
        tune("highfive", () -> {
            play(SNARE, 1, Emotes.HIGHFIVE_HIT, 1, "22");
            play(PLING, mid, Emotes.HIGHFIVE_HIT + 0.08f, 0.09f, "13 17 20 25");
        });
        tune("hug", () -> {
            play(HARP, mid, 0.7f, 0.27f, "6 13 18 22 18 13 4 11 16 20");
            play(CHIME, soft, 1.5f, 0.65f, "22 18 20");
        });
        tune("duodance", () -> {
            beat(0, 0.5f, 11, mid);
            play(BASS, mid, 0, 0.25f, "8 . 20 8 . 8 20 . 5 . 17 5 . 5 17 . 1 . 13 1 . 3 15 .");
            play(HARP, mid, 1, 0.25f, "13 15 17 . 20 17 15 . 13 . 12 13 . . 17 20 24 20 17");
        });
        tune("teamhands", () -> {
            for (int i = 0; i < 3; i++) play(DRUM, 1, CrewEmotes.PUMPS[i], 1, String.valueOf(4 + 2 * i));
            play(PLING, mid, CrewEmotes.THROW, 0.09f, "6+13+18 13 18 22 25");
            play(BIT, soft, CrewEmotes.THROW, 0.18f, "6 13 18 22");
        });
        tune("teamwave", () -> {
            for (int r = 0; r < CrewEmotes.WAVE_ROUNDS; r++) for (int i = 0; i < Duo.CREW; i++) play(i, CHIME, mid, CrewEmotes.up(i, Duo.CREW, r), 1, String.valueOf(new int[]{6, 10, 13, 18, 22}[i] + r));
        });
        tune("teamdance", () -> {
            for (int i = 0; i < CrewEmotes.DANCE_BEATS; i++) {
                float t = when(i), half = when(i + 0.5f);
                play(DRUM, loud, t, 1, "6");
                play(BASS, loud, t, 1, String.valueOf(new int[]{3, 3, 6, 6, 1, 1, 8, 8}[i % 8]));
                play(HAT, soft, half, 1, "18");
                play(BANJO, mid, t, 1, String.valueOf(new int[]{15, 18, 22, 18, 13, 17, 20, 17}[i % 8]));
                play(BANJO, soft, half, 1, String.valueOf(new int[]{18, 22, 18, 15, 17, 20, 17, 13}[i % 8]));
            }
            play(PLING, 1, CrewEmotes.DANCE_END, 1, "3+10+15");
            play(DRUM, 1, CrewEmotes.DANCE_END, 1, "2");
        });
        tune("teamband", EmoteTunes::band);
        tune("teamcamp", EmoteTunes::camp);
    }

    /** When the crew's dance is at a beat ({@link CrewEmotes#beat} the other way round). */
    private static float when(float beat) {
        float v = beat / CrewEmotes.DANCE_BEATS, s = (float) ((-0.6 + Math.sqrt(0.36 + 1.6 * v)) / 0.8);
        return CrewEmotes.DANCE_FROM + s * (CrewEmotes.DANCE_TO - CrewEmotes.DANCE_FROM);
    }

    /** The drummer: what one sees struck is what one hears. */
    private static void strokes(BandEmotes.Hit[] hits, int role) {
        for (BandEmotes.Hit q : hits) {
            switch (q.drum()) {
                case BandEmotes.KICK -> play(role, DRUM, 1, q.t(), 1, "4");
                case BandEmotes.SNARE -> play(role, SNARE, 0.75f, q.t(), 1, "12");
                case BandEmotes.TOM_LEFT -> play(role, DRUM, 0.9f, q.t(), 1, "20");
                case BandEmotes.TOM_RIGHT -> play(role, DRUM, 0.9f, q.t(), 1, "16");
                case BandEmotes.FLOOR_TOM -> play(role, DRUM, 1, q.t(), 1, "11");
                case BandEmotes.HIHAT -> play(role, HAT, 0.5f, q.t(), 1, "20");
                default -> {
                    play(role, SNARE, 0.8f, q.t(), 1, "24");
                    play(role, HAT, 0.8f, q.t(), 1, "8");
                }
            }
        }
    }

    /** „Kapela”: five parts of one song, a bar for each chord – a minor, F, C, G – and a minor again at the end. */
    private static void band() {
        float b = BandEmotes.BEAT, half = b / 2;
        strokes(BandEmotes.BAND_HITS, 1);
        String verse = "3+10 . 3+10 3+10 . 3+10 . 10 | 11+18 . 11+18 11+18 . 11+18 . 18 |", rise = "6+13 6+13 6+13 6+13 8+15 8+15 10+17 10+17 |", drop = "3+10+15 . 3+10 3+10 6+13+18 . 6+13 6+13 | 11+18 . 11+18 11+18 13+20 . 13+20 .";
        play(0, GUITAR, 0.75f, 0, half, verse + " " + rise + " " + drop);
        play(0, GUITAR, 1, BandEmotes.BAND_END, 1, "3+10+15");
        play(0, BASS, 0.8f, 0, b, "3 3 3 3 11 11 11 11 6 6 8 10 3 3 6 6 11 11 1 3");
        play(2, BIT, 0.6f, b * 4, half, "15 . 18 . 20 18 . 15 | 13 . 13 15 17 . 20 . | 22 . 22 20 18 . 20 . | 18 . 17 . 13 . 17 .");
        play(2, BIT, 0.8f, BandEmotes.BAND_END, 0.12f, "15 15 15");
        play(3, PLING, 0.4f, b * 2, half / 2, again(2, "15 18 22 18") + again(4, "11 15 18 23") + again(2, "13 18 22 18") + again(2, "15 20 24 20") + again(4, "15 18 22 18") + again(4, "11 15 18 23"));
        play(3, PLING, 0.7f, BandEmotes.BAND_END, 0.06f, "3 10 15 18 22");
        play(4, FLUTE, 0.7f, b * 8, half, "10 . 13 . 15 . 17 . | 22 . . 20 18 . 15 . | 18 . . 17 13 . 17 .");
        play(4, FLUTE, 0.8f, BandEmotes.BAND_END, 0.2f, "15 15");
    }

    /** „Ognisko”: a slow song – C, G, a minor, F – plucked, clapped, with a tambourine and somebody who hums. */
    private static void camp() {
        float b = BandEmotes.BEAT, half = b / 2;
        play(0, GUITAR, 0.7f, b * 2, half, "6 13 18 22 18 13 18 13 | 1 8 13 17 13 8 13 8 | 3 10 15 18 15 10 15 10 | 11 15 18 23 18 15 6+13+18");
        for (int i = BandEmotes.CAMP_CLAP_FROM; i <= BandEmotes.CAMP_CLAP_TO; i++) play(2, SNARE, 0.25f, i * b, 1, "20");
        for (int i = 2; i <= 14; i += 2) play(3, HAT, 0.4f, i * b, 1, "22");
        play(1, FLUTE, 0.4f, b * 2, b, "18 . 17 15 13 . 13 . 15 . 18 . 18 17");
        play(4, FLUTE, 0.25f, b * 2, b, "13 . 13 10 8 . 8 . 10 . 15 . 15 13");
        play(0, GUITAR, 0.9f, BandEmotes.CAMP_CHEER, 0.05f, "6 13 18 22 25");
    }
}
