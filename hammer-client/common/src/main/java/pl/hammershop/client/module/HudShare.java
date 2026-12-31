package pl.hammershop.client.module;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;

import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * „Układ HUD na kod” (the owner, 29 December: „wysyłasz znajomemu krótki kod i ma taki sam ekran jak Ty”): how the whole HUD
 * looks – which elements are on, where they stand, how big and in what colours, and the style of the glass – taken off this
 * screen ({@link #capture}) and put on another ({@link #apply}). The website keeps it under a code ({@link
 * pl.hammershop.client.core.HudCodes}).
 *
 * <p>Only the look: a text the player typed never goes along, and what an element does for its player stays theirs ({@link #OWN}
 * – „Tryb streamera”, „Auto chodzenie”, the warnings, the to-do list): of those only the place, the size and the colours.
 *
 * <p>A layout is tried on first ({@link #tryOn}); then it is taken ({@link #use}) or put away ({@link #cancel}). The player's
 * own one waits beside it ({@link #swap}) – also through a crash in the middle of the trying ({@link #heal}).
 */
public final class HudShare {
    /** Elements that do something for their player: whether they are on, and how they work, is never taken from a code. */
    public static final Set<String> OWN = Set.of("streamer", "togglesprint", "autowalk", "durability", "lowhealth", "lowfood", "invfull", "breakreminder", "todo", "friendchat", "timer", "lag", "measure");
    /** Of those these settings are a look too (with every colour and the size). */
    private static final Set<String> LOOKS = Set.of("format", "background", "shadow");
    /** Settings that are about this player's computer, not about the look. */
    private static final Set<String> HERE = Set.of("lyrics.lyrics_offset");
    private static final String[] FONTS = {"hammer", "minecraft"};

    /** One element: on (null = left as it is), its place (shares of the free space, −1 = its own) and what is set otherwise than usual. */
    public static final class Entry {
        public Boolean on;
        public float x = -1f;
        public float y = -1f;
        public Map<String, Object> s = new LinkedHashMap<>();
    }

    /** The look of the whole screen. (Kept in the settings file as it is – see Config.Profile.hudMine.) */
    public static final class Layout {
        /** The height of the screen it was made on (GUI pixels), 0 = not known. */
        public int h;
        public float scale = 1f;
        public String accent = "orange";
        public String font = "hammer";
        public String style = "classic";
        public String glass = "light";
        public int blur = 70;
        public int clear = 55;
        public int round = 80;
        public int shine = 62;
        public int shadow = 40;
        public int color = 0xFFFFFF;
        public Map<String, Entry> m = new LinkedHashMap<>();
    }

    private HudShare() {
    }

    /** This setting of this element belongs to its look. */
    static boolean shared(HudModule m, Setting<?> s) {
        if (s instanceof Setting.Text || HERE.contains(m.id + "." + s.id)) return false;
        return !OWN.contains(m.id) || s == m.scale || s instanceof Setting.Color || LOOKS.contains(s.id);
    }

    // ───────────── taken off this screen ─────────────

    /**
     * The HUD as it is. {@code all}: word for word, also what waits for Hammer+ (to put it back later); otherwise what is
     * really seen (to give it away).
     *
     * @param sh the height of the screen in GUI pixels
     */
    public static Layout capture(float sh, boolean all) {
        Config c = Hammer.config();
        Layout l = new Layout();
        l.h = Math.round(sh);
        l.scale = c.hudScaleInUse();
        l.accent = c.accent;
        l.font = c.hudFont;
        l.style = all ? c.hudStyle : c.hudStyleInUse();
        l.glass = c.glass;
        l.blur = c.glassBlur;
        l.clear = c.glassClear;
        l.round = c.glassRound;
        l.shine = c.glassShine;
        l.shadow = c.glassShadow;
        l.color = c.glassColor & 0xFFFFFF;
        for (HudModule m : Modules.HUD) {
            Entry e = new Entry();
            if (!OWN.contains(m.id)) e.on = m.enabled();
            if (m.placed()) {
                e.x = m.data().x;
                e.y = m.data().y;
            }
            for (Setting<?> s : m.settings) {
                if (!shared(m, s)) continue;
                Object raw = m.data().values.get(s.id);
                if (all ? raw != null : s.changed()) e.s.put(s.id, all ? raw : seen(s));
                if (s instanceof Setting.Color k && (all ? Boolean.TRUE.equals(m.data().values.get(s.id + ".chroma")) : k.chroma())) e.s.put(s.id + ".chroma", true);
            }
            l.m.put(m.id, e);
        }
        return l;
    }

    private static Object seen(Setting<?> s) {
        if (s instanceof Setting.Choice c) return c.option();
        if (s instanceof Setting.Color c) return c.get() & 0xFFFFFFFFL;
        if (s instanceof Setting.Slider f) return Math.round(f.get() * 1000f) / 1000.0;
        return s.get();
    }

    // ───────────── put on another ─────────────

    /**
     * The HUD becomes this one. Elements it does not name (a newer or older Hammer Client) stay as they are, values that make no
     * sense here are left out.
     *
     * @param sh the height of this screen in GUI pixels: made on a screen of another size, or with another GUI scale, the whole HUD
     *           becomes bigger or smaller, so that it covers as much of the screen as there; 0 = the size word for word
     */
    public static void apply(Layout l, float sh) {
        Config c = Hammer.config();
        if (Arrays.asList(Theme.ACCENT_IDS).contains(l.accent)) c.accent = l.accent;
        if (Arrays.asList(FONTS).contains(l.font)) c.hudFont = l.font;
        if (Arrays.asList(Config.HUD_STYLES).contains(l.style)) c.hudStyle = l.style;
        if (Arrays.asList(Glass.STYLES).contains(l.glass)) c.glass = l.glass;
        c.glassBlur = percent(l.blur);
        c.glassClear = percent(l.clear);
        c.glassRound = percent(l.round);
        c.glassShine = percent(l.shine);
        c.glassShadow = percent(l.shadow);
        c.glassColor = l.color & 0xFFFFFF;
        c.setHudScale(l.scale * fit(l.h, sh, !Glass.CLASSIC.equals(c.glass)));
        for (HudModule m : Modules.HUD) {
            Entry e = l.m.get(m.id);
            if (e == null) continue;
            boolean placed = e.x >= 0 && e.y >= 0;
            m.data().x = placed ? Math.min(1f, e.x) : -1f;
            m.data().y = placed ? Math.min(1f, e.y) : -1f;
            for (Setting<?> s : m.settings) {
                if (!shared(m, s)) continue;
                Object v = value(s, e.s.get(s.id));
                put(m, s.id, v);
                if (s instanceof Setting.Color k) put(m, s.id + ".chroma", k.allowChroma && Boolean.TRUE.equals(e.s.get(s.id + ".chroma")) ? Boolean.TRUE : null);
            }
            if (e.on != null && !OWN.contains(m.id)) m.setEnabled(e.on);
        }
        Setting.touched();
        c.markDirty();
    }

    private static void put(HudModule m, String key, Object v) {
        if (v == null) m.data().values.remove(key);
        else m.data().values.put(key, v);
    }

    /** What a setting may take, or null. */
    private static Object value(Setting<?> s, Object v) {
        if (s instanceof Setting.Bool) return v instanceof Boolean ? v : null;
        if (s instanceof Setting.Choice c) return v instanceof String t && Arrays.asList(c.options).contains(t) ? v : null;
        if (!(v instanceof Number n) || !Double.isFinite(n.doubleValue())) return null;
        if (s instanceof Setting.Color) return n.longValue() & 0xFFFFFFFFL;
        if (s instanceof Setting.Slider f) return Math.max(f.min, Math.min(f.max, n.doubleValue()));
        return null;
    }

    private static int percent(int v) {
        return Math.max(0, Math.min(100, v));
    }

    /** How much bigger the whole HUD has to be on a screen of `here` GUI pixels to cover as much of it as on one of `there`. */
    static float fit(int there, float here, boolean glass) {
        if (there < 60 || here < 60) return 1f;
        return HudModule.fineOn(there, glass) / there * here / HudModule.fineOn(here, glass);
    }

    /** Something of it is only seen with Hammer+, which is not on here. */
    public static boolean wantsPlus(Layout l) {
        return !Hammer.plus() && !"classic".equals(l.style) && Arrays.asList(Config.HUD_STYLES).contains(l.style);
    }

    // ───────────── trying on, taking, putting back ─────────────

    public static boolean trying() {
        return Hammer.config().hudTrying;
    }

    /** Puts the layout of this code on for a look; the one before it is kept. */
    public static void tryOn(Layout l, String code, float sh) {
        Config c = Hammer.config();
        if (!c.hudTrying) c.hudBefore = capture(0, true);
        c.hudTrying = true;
        c.hudTryCode = code;
        apply(l, sh);
    }

    /** The look was enough: everything as before. */
    public static void cancel() {
        Config c = Hammer.config();
        if (!c.hudTrying) return;
        if (c.hudBefore != null) apply(c.hudBefore, 0);
        done(c);
    }

    /**
     * It stays. The player's own layout waits beside it – and when they only go from one code to the next, still their own one, not the
     * first code's.
     */
    public static void use() {
        Config c = Hammer.config();
        if (!c.hudTrying) return;
        Config.Profile p = c.active();
        boolean untouched = p.hudFromCode && p.hudMine != null && c.hudBefore != null && mark(c.hudBefore).equals(p.hudMark);
        if (!untouched) p.hudMine = c.hudBefore;
        p.hudFromCode = true;
        p.hudCode = c.hudTryCode;
        p.hudMark = mark(capture(0, true));
        done(c);
    }

    private static void done(Config c) {
        c.hudTrying = false;
        c.hudTryCode = "";
        c.hudBefore = null;
        c.markDirty();
        c.saveIfDirty();
    }

    /** The layout that waits beside the one in use (of this profile), or null. */
    public static Layout waiting() {
        return Hammer.config().active().hudMine;
    }

    /** The one in use came from a code, and the player's own one waits. */
    public static boolean fromCode() {
        return Hammer.config().active().hudFromCode && waiting() != null;
    }

    /** The code last used ("" = none). */
    public static String code() {
        return Hammer.config().active().hudCode;
    }

    /** „Wróć do mojego” – and the same way back again: the two change places, so nothing is ever lost. */
    public static void swap() {
        Config c = Hammer.config();
        Config.Profile p = c.active();
        if (p.hudMine == null || c.hudTrying) return;
        Layout now = capture(0, true);
        apply(p.hudMine, 0);
        p.hudMine = now;
        p.hudFromCode = !p.hudFromCode;
        p.hudMark = p.hudFromCode ? mark(capture(0, true)) : "";
        c.markDirty();
        c.saveIfDirty();
    }

    /** The game was closed (or fell) while a layout was being tried on: the player's own one is back. */
    public static void heal() {
        cancel();
    }

    /** A layout in a few signs: the same as long as nothing in it was changed. */
    private static String mark(Layout l) {
        return Integer.toHexString(json(l).toString().hashCode());
    }

    // ───────────── as the website keeps it ─────────────

    public static JsonObject json(Layout l) {
        JsonObject look = new JsonObject();
        look.addProperty("accent", l.accent);
        look.addProperty("font", l.font);
        look.addProperty("style", l.style);
        look.addProperty("glass", l.glass);
        look.addProperty("blur", l.blur);
        look.addProperty("clear", l.clear);
        look.addProperty("round", l.round);
        look.addProperty("shine", l.shine);
        look.addProperty("shadow", l.shadow);
        look.addProperty("color", l.color);
        JsonObject m = new JsonObject();
        for (Map.Entry<String, Entry> one : l.m.entrySet()) {
            Entry e = one.getValue();
            JsonObject o = new JsonObject();
            if (e.on != null) o.addProperty("on", e.on);
            o.add("x", number(e.x));
            o.add("y", number(e.y));
            if (!e.s.isEmpty()) {
                JsonObject s = new JsonObject();
                for (Map.Entry<String, Object> v : e.s.entrySet()) {
                    if (v.getValue() instanceof Boolean b) s.addProperty(v.getKey(), b);
                    else if (v.getValue() instanceof Number n) s.add(v.getKey(), number(n.doubleValue()));
                    else if (v.getValue() instanceof String t) s.addProperty(v.getKey(), t);
                }
                o.add("s", s);
            }
            m.add(one.getKey(), o);
        }
        JsonObject out = new JsonObject();
        out.addProperty("v", 1);
        out.addProperty("h", l.h);
        out.add("scale", number(l.scale));
        out.add("look", look);
        out.add("m", m);
        return out;
    }

    /** Four digits after the point, whole numbers without one – also after a trip through the settings file. */
    private static JsonPrimitive number(double v) {
        double r = Math.round(v * 10_000d) / 10_000d;
        return r == Math.rint(r) ? new JsonPrimitive((long) r) : new JsonPrimitive(r);
    }

    /** What the website sent; null when it is no layout. Nothing in it is trusted: {@link #apply} takes only what fits. */
    public static Layout read(JsonElement answer) {
        try {
            JsonObject o = answer.getAsJsonObject(), look = o.getAsJsonObject("look");
            if (o.get("v").getAsInt() != 1) return null;
            Layout l = new Layout();
            l.h = o.get("h").getAsInt();
            l.scale = o.get("scale").getAsFloat();
            l.accent = look.get("accent").getAsString();
            l.font = look.get("font").getAsString();
            l.style = look.get("style").getAsString();
            l.glass = look.get("glass").getAsString();
            l.blur = look.get("blur").getAsInt();
            l.clear = look.get("clear").getAsInt();
            l.round = look.get("round").getAsInt();
            l.shine = look.get("shine").getAsInt();
            l.shadow = look.get("shadow").getAsInt();
            l.color = look.get("color").getAsInt();
            for (Map.Entry<String, JsonElement> one : o.getAsJsonObject("m").entrySet()) {
                JsonObject e = one.getValue().getAsJsonObject();
                Entry n = new Entry();
                if (e.has("on")) n.on = e.get("on").getAsBoolean();
                n.x = e.get("x").getAsFloat();
                n.y = e.get("y").getAsFloat();
                if (e.has("s")) {
                    for (Map.Entry<String, JsonElement> v : e.getAsJsonObject("s").entrySet()) {
                        JsonPrimitive p = v.getValue().getAsJsonPrimitive();
                        n.s.put(v.getKey(), p.isBoolean() ? (Object) p.getAsBoolean() : p.isNumber() ? (Object) p.getAsDouble() : p.getAsString());
                    }
                }
                l.m.put(one.getKey(), n);
            }
            return Float.isFinite(l.scale) && !l.m.isEmpty() ? l : null;
        } catch (RuntimeException e) {
            return null;
        }
    }
}
