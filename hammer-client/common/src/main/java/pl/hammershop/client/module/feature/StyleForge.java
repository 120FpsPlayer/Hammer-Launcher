package pl.hammershop.client.module.feature;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.core.Styles208Live;
import pl.hammershop.client.core.Styles208Things;
import pl.hammershop.client.module.Module;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Kuźnia stylów”: the look of swords, tools, the shield, the totem, armour, End Crystals, blocks, fire, particles … on
 * the player's own screen. What is picked is kept in the profile like every module's settings – one short line per thing
 * ("s.sword": "neon;c=-;g=70 …", see {@link Styles208#save}) and the player's own saved styles – and set on a screen of
 * its own ({@link pl.hammershop.client.screens.StyleForgeScreen}). {@link Styles208Live} paints it.
 */
public final class StyleForge extends Module {
    private static final String ONE = "s.", SAVED = "saved";
    /** At most this many styles of one's own. */
    public static final int MAX_SAVED = 60;

    /** A style the player saved under a name of their own: for the thing it was made on, but any thing may wear it. */
    public record Saved(String name, String thing, Styles208.Spec spec) {
    }

    /** What is worn now, read from the profile once and kept until it changes (asked for every drawn item). */
    private Map<String, Styles208.Spec> worn = Map.of();
    private Object readFrom;
    private boolean readOn;
    private int version;

    public StyleForge() {
        super("styleforge", "wand", Category.VISUAL, true);
    }

    private Map<String, Styles208.Spec> worn() {
        Object values = data().values;
        boolean on = enabled();
        if (values == readFrom && on == readOn) return worn;
        readFrom = values;
        readOn = on;
        version++;
        if (!on) return worn = Map.of();
        Map<String, Styles208.Spec> out = new LinkedHashMap<>();
        for (Styles208Things.Thing t : Styles208Things.things()) {
            Styles208.Spec s = Styles208.load(data().values.get(ONE + t.id()));
            if (s != null) out.put(t.id(), s);
        }
        return worn = Collections.unmodifiableMap(out);
    }

    /** The style a thing wears, or null for as in the game (also while the module is off). */
    public Styles208.Spec spec(String thing) {
        return worn().get(thing);
    }

    /** Every thing with a style. */
    public Map<String, Styles208.Spec> all() {
        return worn();
    }

    /** Goes up whenever something worn has changed. */
    public int version() {
        worn();
        return version;
    }

    /** Gives a thing a style; null = as in the game. A style that changes nothing is none. */
    public void set(String thing, Styles208.Spec spec) {
        Styles208Things.Thing t = Styles208Things.thing(thing);
        if (t == null) return;
        if (spec == null || spec.look() == Styles208.GAME && spec.color() < 0 && spec.glow() == 0 && spec.shine() == 0 && (spec.size() == 100 || !t.sizes()) && (t.extra() == null || spec.extra() == t.extraDefault())) {
            data().values.remove(ONE + thing);
        } else data().values.put(ONE + thing, Styles208.save(spec));
        readFrom = null;
        Hammer.config().markDirty();
    }

    /** Everything as in the game again. The saved styles stay. */
    public void clear() {
        data().values.keySet().removeIf(k -> k.startsWith(ONE));
        readFrom = null;
        Hammer.config().markDirty();
    }

    @Override
    public void resetSettings() {
        super.resetSettings();
        clear();
    }

    // ───────────── one's own styles ─────────────

    public List<Saved> saved() {
        List<Saved> out = new ArrayList<>();
        if (!(data().values.get(SAVED) instanceof List<?> list)) return out;
        for (Object o : list) {
            // "code|name"
            if (!(o instanceof String s) || s.indexOf('|') < 0) continue;
            Styles208.Read r = Styles208.read(s.substring(0, s.indexOf('|')));
            if (r != null) out.add(new Saved(s.substring(s.indexOf('|') + 1), r.slot(), r.spec()));
        }
        return out;
    }

    /** Keeps a style under a name; false when there are {@link #MAX_SAVED} already. */
    public boolean save(String name, String thing, Styles208.Spec spec) {
        List<Saved> all = saved();
        if (all.size() >= MAX_SAVED) return false;
        String n = name == null ? "" : name.replaceAll("\\p{Cntrl}", " ").trim();
        if (n.length() > 20) n = n.substring(0, 20).trim();
        all.add(new Saved(n.isEmpty() ? Hammer.t("forge.own") + " " + (all.size() + 1) : n, thing, spec));
        store(all);
        return true;
    }

    public void forget(int index) {
        List<Saved> all = saved();
        if (index < 0 || index >= all.size()) return;
        all.remove(index);
        store(all);
    }

    private void store(List<Saved> all) {
        List<String> out = new ArrayList<>();
        for (Saved s : all) out.add(Styles208.code(s.thing(), s.spec()) + "|" + s.name());
        if (out.isEmpty()) data().values.remove(SAVED);
        else data().values.put(SAVED, out);
        Hammer.config().markDirty();
    }

    // ───────────── at work ─────────────

    @Override
    public void tick() {
        Styles208Live.tick(Hammer.platform(), worn(), version());
    }

    @Override
    public void onDisable() {
        // switched off, or another profile: that one's styles come with the next tick – or the game's own pictures back now
        readFrom = null;
        Styles208Live.tick(Hammer.platform(), Map.of(), ++version);
    }

    /** Which of the things this game version can show in a style at all. */
    public static boolean can(Styles208Things.Thing t, Platform p) {
        return switch (t.stage()) {
            case SPARKS -> p.supports(Platform.Feature.STYLE_PARTICLES);
            case SKIN -> p.supports(Platform.Feature.STYLE_HANDS); // (1.8.9 draws no item skins)
            default -> p.supports(Platform.Feature.STYLES);
        };
    }

    /** The size and the glow of this thing can be set on this game version. */
    public static boolean canGrow(Styles208Things.Thing t, Platform p) {
        return t.sizes() && switch (t.stage()) {
            case CRYSTAL -> p.supports(Platform.Feature.STYLE_CRYSTAL);
            case SPARKS -> p.supports(Platform.Feature.STYLE_PARTICLES);
            default -> p.supports(Platform.Feature.STYLE_HANDS);
        };
    }

    public static boolean canGlow(Styles208Things.Thing t, Platform p) {
        return t.glows() && p.supports(t.stage() == Styles208Things.Stage.CRYSTAL ? Platform.Feature.STYLE_CRYSTAL : Platform.Feature.STYLE_HANDS);
    }
}
