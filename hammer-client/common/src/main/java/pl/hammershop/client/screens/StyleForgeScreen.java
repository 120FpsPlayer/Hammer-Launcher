package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Forge;
import pl.hammershop.client.core.ItemSkins;
import pl.hammershop.client.core.LookSync;
import pl.hammershop.client.core.Styles208;
import pl.hammershop.client.core.Styles208Scene;
import pl.hammershop.client.core.Styles208Stage;
import pl.hammershop.client.core.Styles208Things;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.StyleForge;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;

/**
 * „Kuźnia stylów”: on the left what can be given a look, in the middle the very thing – big, turning, dragged round with
 * the mouse – over the ready looks and the player's own ones, on the right everything to make it their own: a colour, the
 * glow, the shine, the size, moving colours. Every click shows in the game at once. A look can be kept under a name or sent
 * to a friend as a short code. The colour of a hit and the hitboxes are the settings of those modules, shown here too.
 *
 * <p>„Z Szafy”: under a sword, a tool, the shield and the bow stands one button for every kind of item („Kilofy”, „Siekiery”…,
 * the owner, 30 December) with what is worn on it; a click opens a window with all the item skins of that kind the player has in
 * the launcher ({@link #skins}). A click there
 * puts one on – here and in the launcher ({@link LookSync}) – and it is what the forge works on: as it was made in the
 * launcher, with what „Przekuwanie” gave it, until a style is laid over it; „Przywróć” gives that very skin back.
 */
public final class StyleForgeScreen extends UiScreen {
    private static final String HIT = "hit", BOXES = "hitbox", SKY = "sky";
    private static final String STAGE = "forge/stage", TILES = "forge/tiles", LIST = "forge/list", SQUARE = "forge/square", CLOSET = "forge/closet";
    private static final int COLS = 6;

    private final StyleForge forge = Modules.styleForge;
    private final Platform platform = Hammer.platform();
    private final Styles208Scene scene, small;
    private String group = "sword";
    private String thing = "sword";
    private int kind;
    // the stage
    private float yaw = -0.62f, pitch = 0.24f, spin = 0.5f;
    private int dragging; // 0 nothing, 1 the thing, 2 the colour square, 3 the hue
    private float dragX, dragY;
    private float stageAt = -1;
    private int stageW, stageH;
    // the little pictures
    private String tilesFor = "", listFor = "";
    private int tileW, tileH, listSize, made;
    private int[] tiles = {}, list = {};
    private boolean tilesReady, listReady;
    // the colour being picked
    private float hue, saturation, value;
    private String colorOf = "";
    private float squareHue = -1;
    private int squareW, squareH;
    // a name being typed, and a word in the corner
    private String naming;
    private String said;
    private boolean bad;
    private float saidAt = -10, sureAt = -10;

    public StyleForgeScreen() {
        Platform.Textures t = platform.textures();
        scene = t == null ? null : new Styles208Scene(t, new Styles208Stage());
        small = t == null ? null : new Styles208Scene(t, new Styles208Stage());
        show("sword");
    }

    /** Opens on this thing („crystal”) or this entry of the list („hit”). */
    public StyleForgeScreen(String what) {
        this();
        Styles208Things.Thing t = Styles208Things.thing(what);
        if (t != null) {
            group = t.group();
            thing = t.id().equals(t.group()) ? first(t.group(), t.id()) : t.id();
        } else if (entries().contains(what)) pick(what);
    }

    /** The thing shown, or „hit” / „hitbox”. */
    public String shown() {
        return thing;
    }

    // ───────────── what there is ─────────────

    private List<String> entries() {
        List<String> out = new ArrayList<>();
        for (String g : Styles208Things.groups()) if (!things(g).isEmpty()) out.add(g);
        if (Modules.hitColor != null) out.add(HIT);
        if (Modules.hitboxes != null) out.add(BOXES);
        if (Modules.sky != null) out.add(SKY);
        return out;
    }

    /** The things of an entry this game version has (an old one has no shield, no End Crystal …). */
    private List<Styles208Things.Thing> things(String g) {
        List<Styles208Things.Thing> out = new ArrayList<>();
        Platform.Textures t = platform.textures();
        for (Styles208Things.Thing th : Styles208Things.of(g)) {
            if (!StyleForge.can(th, platform) || t == null) continue;
            boolean here = th.paints().isEmpty();
            for (Styles208Things.Paint p : th.paints()) if (!here && t.picture(p.id()) != null) here = true;
            if (here) out.add(th);
        }
        return out;
    }

    private void pick(String entry) {
        if (entry.equals(SKY)) {
            ModMenuScreen s = new ModMenuScreen(Modules.sky);
            s.parent = this;
            Hammer.open(s);
            return;
        }
        show(entry);
        kind = 0;
        naming = null;
        stageAt = -1;
    }

    private void show(String entry) {
        group = entry;
        List<Styles208Things.Thing> all = things(entry);
        thing = first(entry, all.isEmpty() ? entry : all.get(0).id());
    }

    // ── the skins of the launcher's Szafa ──

    /** This game version draws item skins at all. */
    private boolean closet() {
        return platform.supports(Platform.Feature.STYLE_HANDS);
    }

    /** What an entry of the list opens on: the skin the player wears there, else the game's own thing. */
    private String first(String entry, String plain) {
        if (closet()) for (String slot : Styles208Things.slots(entry)) if (worn(slot) != null) return worn(slot);
        return plain;
    }

    /** The skin worn on this kind of item now, or null. */
    private static String worn(String slot) {
        return ItemSkins.of(null, true, slot);
    }

    /** How a skin was reforged in the launcher, or null (also for a thing of the game's own). */
    private static Forge.Mark mark(String thing) {
        String slot = Styles208Things.slotOf(thing);
        return slot == null ? null : thing.equals(worn(slot)) ? Forge.of(null, true, slot) : LookSync.mark(thing);
    }

    /** The skins of a kind the player may wear (Hammer+, bought, from a season or a code). */
    private static List<String> mine(String slot) {
        List<String> out = new ArrayList<>();
        for (String id : ItemSkins.ids(slot)) if (Hammer.config().mayUse(Hammer.plus(), slot, id)) out.add(id);
        return out;
    }

    private static boolean flat(Styles208Things.Thing t) {
        String slot = Styles208Things.slotOf(t.id());
        return t.stage() == Styles208Things.Stage.ITEM || t.stage() == Styles208Things.Stage.ARMOR || slot != null && !slot.equals(ItemSkins.SHIELD) && !slot.equals(ItemSkins.TRIDENT);
    }

    /** The name over the stage and on the first tile: a skin has one of its own. */
    private static String title(Styles208Things.Thing t, Styles208.Spec s) {
        return t.stage() == Styles208Things.Stage.SKIN ? Hammer.t("itemskin." + t.id()) : name(s);
    }

    /** One place of the row: a kind of item without a skin (id null), or a skin of it. */
    private record Place(String slot, String id) {
    }

    private List<Place> places = List.of();
    private String closetFor = "";
    private int closetSize, closetNext;
    private int[] closet = {};
    private boolean closetReady;
    /** Where the forge itself stands: the window of a kind is laid over it. */
    private float[] over = {0, 0, 0, 0};

    /** „Z Szafy”: a button for every kind of item of this entry – what is worn on it, and how many there are to choose from. */
    private void closet(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        List<String> kinds = Styles208Things.slots(group);
        String head = Hammer.t("forge.closet");
        d.textIn(head, x + 1, y, 30, 8.2f, 0xE6F7EFE7, Font.BOLD);
        float left = d.textWidth(head, 8.2f, Font.BOLD) + 11, gap = 7, bw = Math.min(190, (w - left - gap * (kinds.size() - 1)) / kinds.size()), px = x + left;
        for (String slot : kinds) {
            String on = worn(slot);
            int many = mine(slot).size();
            boolean hot = ui.hover(px, y, bw, 30), shown = on == null ? thing.equals(group) : on.equals(thing);
            float a = ui.hoverAnim("kind." + slot, hot || ui.windowOpen("skins." + slot));
            ui.mark("closet." + slot, px, y, bw, 30);
            Look.tile(d, px, y, bw, 30, 10, Math.max(a, on != null ? 0.45f : 0));
            if (shown && on != null) Look.ring(d, px, y, bw, 30, 10, Draw.alpha(Theme.accentLight(), 0.8f));
            int at = placeOf(slot, on);
            if (closetReady && at >= 0) picture(d, at, px + 5, y + 3, 24 * (1 + 0.06f * a), 0xFFFFFFFF);
            float tw = bw - 52;
            d.text(d.ellipsis(Hammer.t("forge.ks." + slot), tw, 8.6f, Font.BOLD), px + 34, y + 5, 8.6f, 0xFFFFFFFF, Font.BOLD);
            d.text(d.ellipsis(on == null ? Hammer.t(many == 0 ? "forge.closet_empty" : "forge.closet_none") : Hammer.t("itemskin." + on), tw, 7.2f, Font.MEDIUM), px + 34, y + 16.5f, 7.2f, on == null ? 0xB3F7EFE7 : Theme.accentLight(), Font.MEDIUM);
            d.icon("right", px + bw - 15, y + 10.5f, 9, Draw.mix(0x99F7EFE7, 0xFFFFFFFF, a));
            if (ui.click(px, y, bw, 30)) {
                platform.clickSound();
                openSkins(ui, slot);
            }
            px += bw + gap;
        }
    }

    private void openSkins(Ui ui, String slot) {
        naming = null;
        ui.resetScroll("skins");
        float at = ui.time;
        ui.openWindow("skins." + slot, u -> skins(u, slot, u.time - at));
    }

    /** Which picture of the sheet shows this skin (id null: the item without one), or -1. */
    private int placeOf(String slot, String id) {
        for (int i = 0; i < places.size(); i++) if (places.get(i).slot().equals(slot) && java.util.Objects.equals(places.get(i).id(), id)) return i;
        return -1;
    }

    private void picture(Draw d, int i, float x, float y, float side, int tint) {
        d.region(CLOSET, closetSize * places.size(), closetSize, closetSize * i, 0, closetSize, closetSize, x, y, side, side, tint);
    }

    /** What there is to choose from in this entry: for every kind first the item without a skin, then the player's skins. */
    private void places(Draw d) {
        List<Place> all = new ArrayList<>();
        if (closet()) for (String slot : Styles208Things.slots(group)) {
            all.add(new Place(slot, null));
            for (String id : mine(slot)) all.add(new Place(slot, id));
        }
        places = all;
        if (!all.isEmpty()) closetPictures(Math.max(10, Math.round(44 * d.unit())));
    }

    /** The window of one kind: every skin the player has, big and with its name, over the forge; a click puts it on. */
    private float[] skins(Ui ui, String kind, float age) {
        Draw d = ui.d;
        float x = over[0], y = over[1], w = over[2], h = over[3];
        List<Place> mine = new ArrayList<>();
        for (Place p : places) if (p.slot().equals(kind)) mine.add(p);
        if (mine.isEmpty()) { // (the launcher took the skins away, or another entry came)
            ui.closeWindow();
            return over;
        }
        float in = Hammer.animations() ? Math.min(1, age / 0.16f) : 1, ease = 1 - (1 - in) * (1 - in);
        d.rrect(x, y, w, h, 16, Draw.alpha(0xFF0E0908, 0.66f * ease));
        boolean none = mine.size() == 1;
        int cols = Math.min(5, Math.max(3, mine.size()));
        float gap = 8, tw = 92, th = 84, pw = Math.min(w - 40, cols * (tw + gap) - gap + 32);
        cols = Math.max(2, Math.min(cols, (int) ((pw - 32 + gap) / (tw + gap))));
        tw = (pw - 32 - gap * (cols - 1)) / cols;
        int rows = (mine.size() + cols - 1) / cols;
        float body = rows * (th + gap) - gap, foot = none ? 30 : 0, ph = Math.min(h - 30, 46 + body + 16 + foot), px = x + (w - pw) / 2, py = y + (h - ph) / 2 + (1 - ease) * 10;
        ui.mark("skins", px, py, pw, ph);
        Look.panel(d, px, py, pw, ph, 14);
        d.text(Hammer.t("forge.ks." + kind), px + 16, py + 11, 12, 0xFFFFFFFF, Font.BOLD);
        d.text(Hammer.t(none ? "forge.closet_empty" : "forge.closet_pick"), px + 16, py + 26.5f, 7.6f, 0xCCF7EFE7, Font.MEDIUM);
        if (ui.iconButton("skins.close", "close", px + pw - 32, py + 11, 20, null)) ui.closeWindow();
        float top = py + 44, view = ph - 44 - 10 - foot;
        ui.beginScroll("skins", px + 10, top, pw - 20, view, body + 6);
        for (int i = 0; i < mine.size(); i++) {
            Place p = mine.get(i);
            float tx = px + 16 + i % cols * (tw + gap), ty = top + 3 + i / cols * (th + gap);
            boolean on = p.id() == null ? worn(p.slot()) == null : p.id().equals(worn(p.slot())), hot = ui.hover(tx, ty, tw, th);
            float a = ui.hoverAnim("skin." + p.slot() + "." + p.id(), hot);
            ui.mark("skin." + (p.id() == null ? p.slot() : p.id()), tx, ty, tw, th);
            Look.tile(d, tx, ty, tw, th, 11, Math.max(a, on ? 0.6f : 0));
            if (on) Look.ring(d, tx, ty, tw, th, 11, Theme.accentLight());
            float side = 48 * (1 + 0.08f * a);
            int at = placeOf(p.slot(), p.id());
            if (closetReady && at >= 0) picture(d, at, tx + (tw - side) / 2, ty + 32 - side / 2, side, 0xFFFFFFFF);
            // a dot: this skin has a style of the forge
            if (forge.spec(p.id() == null ? group : p.id()) != null) d.circle(tx + tw - 9, ty + 9, 2.6f, Theme.accentLight());
            String name = Hammer.t(p.id() == null ? "forge.closet_none" : "itemskin." + p.id());
            float size = d.textWidth(name, 8.2f, Font.BOLD) <= tw - 8 ? 8.2f : 7.2f;
            d.textCentered(d.ellipsis(name, tw - 6, size, Font.BOLD), tx + tw / 2, ty + (on ? 61 : 65), size, 0xFFFFFFFF, Font.BOLD);
            if (on) d.textCentered(Hammer.t("forge.closet_on"), tx + tw / 2, ty + 71.5f, 6.8f, Theme.accentLight(), Font.BOLD);
            if (ui.click(tx, ty, tw, th)) {
                platform.clickSound();
                put(ui, p, on);
                ui.closeWindow();
                break;
            }
        }
        ui.endScroll();
        if (none) d.textCentered(d.ellipsis(Hammer.t("forge.closet_hint"), pw - 24, 7.8f, Font.MEDIUM), px + pw / 2, py + ph - 25, 7.8f, 0xCCF7EFE7, Font.MEDIUM);
        return new float[] {px, py, pw, ph};
    }

    private void put(Ui ui, Place p, boolean on) {
        if (!on) {
            boolean done = LookSync.pick(p.slot(), p.id());
            say(ui, Hammer.t(!done ? "forge.closet_no" : p.id() == null ? "forge.closet_off" : "forge.closet_worn"), !done);
            if (!done) return;
        }
        thing = p.id() == null ? group : p.id();
        kind = 0;
        naming = null;
        colorOf = listFor = "";
        stageAt = -1;
    }

    /** The little pictures of the row, each as it looks in the hand now: a few a frame, made again when one changes. */
    private void closetPictures(int size) {
        StringBuilder key = new StringBuilder(group).append(size).append('/').append(platform.textures().generation()).append('/').append(forge.version());
        for (Place p : places) key.append(',').append(p.id()).append(mark(p.id()));
        if (!key.toString().equals(closetFor)) {
            boolean same = closetSize == size && closet.length == size * size * places.size() && closetFor.startsWith(group + size + "/");
            closetFor = key.toString();
            closetSize = size;
            closetNext = 0;
            if (!same) {
                closet = new int[size * size * places.size()];
                closetReady = false;
            }
        }
        if (closetNext >= places.size()) return;
        long until = System.nanoTime() + 6_000_000;
        while (closetNext < places.size() && System.nanoTime() < until) {
            int i = closetNext++;
            Place p = places.get(i);
            Styles208Things.Thing t = Styles208Things.thing(p.id() == null ? group : p.id());
            int which = 0;
            if (p.id() == null) {
                List<Styles208Things.Paint> kinds = small.kinds(t);
                for (int k = kinds.size() - 1; k >= 0; k--) if (kinds.get(k).id().equals("item/" + p.slot()) || kinds.get(k).id().equals("item/diamond_" + p.slot())) which = k;
            }
            boolean flat = flat(t);
            int[] px = small.draw(t, forge.spec(t.id()), mark(p.id()), which, size, size, flat ? 0 : -0.6f, flat ? 0 : 0.2f, 0.6f, true);
            for (int r = 0; r < size; r++) System.arraycopy(px, r * size, closet, r * size * places.size() + i * size, size);
        }
        platform.setImage(CLOSET, closet, size * places.size(), size);
        if (closetNext >= places.size()) closetReady = true;
    }

    /** What the launcher's „Przekuwanie” gave the skin on the stage: said in one line, so nobody looks for it here. */
    private void reforged(Ui ui, Forge.Mark m, float x, float y, float w) {
        Draw d = ui.d;
        String head = Hammer.t("forge.made") + ":";
        float at = x, size = 7.8f;
        d.icon("hammer", at, y + 3.2f, 8.5f, Theme.accentLight());
        at += 12;
        d.textIn(head, at, y, 15, size, 0xE6F7EFE7, Font.BOLD);
        at += d.textWidth(head, size, Font.BOLD) + 5;
        List<String> words = new ArrayList<>();
        for (int i = 0; i < 2; i++) {
            int rgb = i == 0 ? m.color() : m.glow();
            if (rgb < 0) continue;
            if (i == 1) d.glow(at + 4, y + 7.5f, 7, Draw.alpha(0xFF000000 | rgb, 0.8f));
            d.circle(at + 4, y + 7.5f, 3.4f, 0xFF000000 | rgb);
            String word = Hammer.t(i == 0 ? "forge.made_color" : "forge.made_glow");
            d.textIn(word, at + 10, y, 15, size, 0xE6F7EFE7, Font.MEDIUM);
            at += d.textWidth(word, size, Font.MEDIUM) + 16;
        }
        if (m.specks() != null) words.add(Hammer.t("forge.sp." + m.specks()));
        for (Forge.Word word : m.words()) words.add("„" + word.text() + "”");
        d.textIn(d.ellipsis(String.join(" · ", words), Math.max(10, x + w - at), size, Font.MEDIUM), at, y, 15, size, 0xE6F7EFE7, Font.MEDIUM);
        if (ui.hover(x, y, w, 15)) ui.tooltip(Hammer.t("forge.made_hint"));
        ui.mark("made", x, y, w, 15);
    }

    private Styles208Things.Thing current() {
        return Styles208Things.thing(thing);
    }

    /** What the thing on the stage wears; for the sliders something is always there – the game's look. */
    private Styles208.Spec spec() {
        Styles208.Spec s = forge == null ? null : forge.all().get(thing);
        return s != null ? s : plain();
    }

    private Styles208.Spec plain() {
        Styles208Things.Thing t = current();
        return new Styles208.Spec(Styles208.GAME.id(), -1, 0, 0, 100, false, t == null ? 50 : t.extraDefault());
    }

    private void wear(Styles208.Spec s) {
        if (forge == null) return;
        if (!forge.enabled()) forge.setEnabled(true);
        forge.set(thing, s);
        listFor = "";
    }

    /** A look as it is meant: picking a tile sets its glow too, the size and the thing's own slider stay as the player set them. */
    private Styles208.Spec dressed(Styles208.Style look, Styles208.Spec now) {
        boolean first = now.look() == Styles208.GAME && now.glow() == 0;
        return new Styles208.Spec(look.id(), -1, first ? 60 : now.glow(), now.shine(), now.size(), now.moving(), now.extra());
    }

    // ───────────── drawing ─────────────

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        float in = ui.enter(0f, 0.28f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.34f * in);
        else Backdrop.menu(ui, false);
        float w = Math.min(880, ui.w - 24), h = Math.min(520, ui.h - 22), x = (ui.w - w) / 2, y = (ui.h - h) / 2 + (1 - in) * 14;
        Look.panel(d, x, y, w, h, 16);
        over = new float[] {x, y, w, h};
        if (forge == null || scene == null) {
            d.textCentered(Hammer.t("forge.none"), x + w / 2, y + h / 2 - 6, 11, Theme.MUTED, Font.BOLD);
            return;
        }
        places(d);
        float left = Math.min(150, w * 0.19f), right = Math.min(182, w * 0.235f);
        list(ui, x + 12, y + 12, left, h - 24);
        float mx = x + 12 + left + 12, mw = w - 24 - left - right - 24;
        middle(ui, mx, y + 12, mw, h - 24);
        controls(ui, x + w - 12 - right, y + 12, right, h - 24);
        word(ui, mx + mw / 2, y + h - 40);
    }

    // ── the list on the left ──

    private void list(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        d.logo(x + 4, y + 2, 26, 0xFFFFFFFF);
        d.text(Hammer.t("forge.title"), x + 35, y + 7.5f, 12, Theme.TEXT, Font.BOLD);
        List<String> entries = entries();
        float top = y + 40, foot = 46, row = Math.min(29, (h - 40 - foot) / entries.size());
        pictures(ui, entries, Math.max(8, Math.round((row - 7) * d.unit())));
        for (int i = 0; i < entries.size(); i++) {
            String e = entries.get(i);
            float ry = top + i * row, rh = row - 3;
            boolean sel = e.equals(group), hot = ui.hover(x, ry, w, rh);
            float a = ui.hoverAnim("e." + e, hot);
            ui.mark("entry." + e, x, ry, w, rh);
            if (sel) Look.chosen(d, x, ry, w, rh, 9);
            else if (a > 0.01f) d.rrect(x, ry, w, rh, 9, Draw.alpha(0xFFFFFFFF, 0.10f * a));
            float side = rh - 4;
            if (listReady && !e.equals(HIT) && !e.equals(BOXES) && !e.equals(SKY)) {
                d.region(LIST, listSize * entries.size(), listSize, listSize * i, 0, listSize, listSize, x + 6, ry + 2, side, side, 0xFFFFFFFF);
            } else d.icon(e.equals(HIT) ? "drop" : e.equals(BOXES) ? "target" : "sky", x + 6 + side * 0.2f, ry + 2 + side * 0.2f, side * 0.6f, sel ? 0xFFFFFFFF : Theme.TEXT);
            String label = Hammer.t("forge.g." + e);
            float size = d.textWidth(label, 9, Font.BOLD) <= w - side - 24 ? 9 : 7.8f;
            d.textIn(d.ellipsis(label, w - side - 20, size, Font.BOLD), x + 13 + side, ry, rh, size, sel ? 0xFFFFFFFF : Draw.mix(0xFFEADFD6, 0xFFFFFFFF, a), Font.BOLD);
            // a dot: something here has a look of its own
            if (!sel && dressed(e)) d.circle(x + w - 9, ry + rh / 2, 2.2f, Theme.accentLight());
            if (ui.click(x, ry, w, rh)) {
                platform.clickSound();
                pick(e);
            }
        }
        float fy = y + h - foot + 6;
        d.text(Hammer.t("forge.only1"), x + 4, fy, 7.2f, 0xCCEADFD6, Font.MEDIUM);
        d.text(Hammer.t("forge.only2"), x + 4, fy + 10, 7.2f, 0xCCEADFD6, Font.MEDIUM);
        // everything back – asked twice
        boolean sure = ui.time - sureAt < 3, any = !forge.all().isEmpty();
        if (any) {
            boolean hot = ui.hover(x, fy + 21, w, 16);
            float a = ui.hoverAnim("clear", hot);
            ui.mark("clear", x, fy + 21, w, 16);
            d.icon("reset", x + 4, fy + 24.5f, 8, sure ? Theme.ERR : Draw.mix(0xB3EADFD6, 0xFFFFFFFF, a));
            d.textIn(Hammer.t(sure ? "forge.sure" : "forge.clear"), x + 16, fy + 20.5f, 16, 7.6f, sure ? Theme.ERR : Draw.mix(0xB3EADFD6, 0xFFFFFFFF, a), Font.BOLD);
            if (ui.click(x, fy + 21, w, 16)) {
                platform.clickSound();
                if (sure) {
                    forge.clear();
                    listFor = tilesFor = "";
                    sureAt = -10;
                } else sureAt = ui.time;
            }
        }
    }

    private boolean dressed(String entry) {
        if (entry.equals(HIT)) return Modules.hitColor.enabled();
        if (entry.equals(BOXES)) return Modules.hitboxes.enabled();
        if (entry.equals(SKY)) return Modules.sky.enabled();
        for (Styles208Things.Thing t : Styles208Things.of(entry)) if (forge.spec(t.id()) != null) return true;
        if (closet()) for (String slot : Styles208Things.slots(entry)) if (worn(slot) != null) return true;
        return false;
    }

    /** The little pictures of the list, each thing in the look it wears: made again when one changes, one a frame. */
    private void pictures(Ui ui, List<String> entries, int size) {
        String key = size + "/" + entries.size() + "/" + platform.textures().generation() + "/" + forge.version() + Hammer.config().itemSkins + Hammer.config().forge;
        if (!key.equals(listFor)) {
            listFor = key;
            if (listSize != size || list.length != size * size * entries.size()) {
                listSize = size;
                list = new int[size * size * entries.size()];
                listReady = false;
            }
            made = 0;
        }
        for (int n = 0; n < 3 && made < entries.size(); n++, made++) {
            List<Styles208Things.Thing> all = things(entries.get(made));
            if (all.isEmpty()) continue;
            Styles208Things.Thing t = all.get(0);
            for (Styles208Things.Thing o : all) if (o.stage() != Styles208Things.Stage.SPARKS && forge.spec(o.id()) != null) {
                t = o;
                break;
            }
            t = Styles208Things.thing(first(t.group(), t.id()));
            boolean flat = flat(t);
            int[] px = small.draw(t, forge.spec(t.id()), mark(t.id()), 0, size, size, flat ? 0 : -0.7f, flat ? 0 : 0.5f, 0.6f, true);
            for (int r = 0; r < size; r++) System.arraycopy(px, r * size, list, r * size * entries.size() + made * size, size);
            if (made == entries.size() - 1 || listReady) platform.setImage(LIST, list, size * entries.size(), size);
            if (made == entries.size() - 1) listReady = true;
        }
        if (made >= entries.size() && !listReady) {
            platform.setImage(LIST, list, size * entries.size(), size);
            listReady = true;
        }
    }

    // ── the middle: the thing and the looks ──

    private void middle(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        List<Styles208Things.Thing> all = things(group);
        boolean chips = all.size() > 1, closet = closet() && !Styles208Things.slots(group).isEmpty();
        float sh = Math.max(120, h * (chips || closet ? 0.41f : 0.45f));
        stage(ui, x, y, w, sh);
        float ty = y + sh + 9;
        if (chips) {
            chips(ui, all, x, ty, w);
            ty += 26;
        }
        if (closet) {
            closet(ui, x, ty - 3, w);
            ty += 33;
        }
        if (group.equals(HIT) || group.equals(BOXES)) colours(ui, x, ty, w, y + h - ty);
        else looks(ui, x, ty, w, y + h - ty);
    }

    private void stage(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        Look.pane(d, x, y, w, h, 14);
        ui.mark("stage", x, y, w, h);
        Styles208Things.Thing t = current();
        Styles208.Spec s = spec();
        int light = t != null ? s.light() : group.equals(HIT) ? hitColor() : boxColor() & 0xFFFFFF;
        // light in the colour of the look behind the thing
        float pulse = Hammer.animations() ? 0.85f + 0.15f * (float) Math.sin(ui.time * 1.3f) : 1;
        d.clip(x + 1, y + 1, w - 2, h - 2);
        d.glow(x + w * 0.5f, y + h * 0.52f, h * 0.95f, Draw.alpha(light | 0xFF000000, 0.30f * pulse));
        d.glow(x + w * 0.62f, y + h * 0.75f, h * 0.7f, Draw.alpha(light | 0xFF000000, 0.16f));
        embers(ui, x, y, w, h, light | 0xFF000000);

        // turning: by itself, or with the mouse
        boolean over = ui.hover(x, y, w, h);
        if (over && ui.pressed && ui.mx < x + w - 60) {
            dragging = 1;
            dragX = ui.mx;
            dragY = ui.my;
            ui.pressed = false;
        }
        if (dragging == 1) {
            yaw += (ui.mx - dragX) * 0.012f;
            pitch = Math.max(-1.2f, Math.min(1.2f, pitch + (ui.my - dragY) * 0.010f));
            dragX = ui.mx;
            dragY = ui.my;
            spin = 0;
            if (!ui.down) dragging = 0;
        } else if (Hammer.animations()) {
            spin = Math.min(0.5f, spin + ui.dt * 0.2f);
            yaw += spin * ui.dt * 0.9f;
        }
        picture(ui, x, y, w, h, t, s);
        d.unclip();

        String title = t == null ? Hammer.t("forge.g." + group) : title(t, s);
        d.shadow(x + 16, y + 16, d.textWidth(title, 16, Font.BOLD), 16, 9, 0x40000000);
        d.text(title, x + 17, y + 13, 16, 0xFFFFFFFF, Font.BOLD);
        boolean skin = t != null && t.stage() == Styles208Things.Stage.SKIN;
        List<Styles208Things.Paint> kinds = t == null || skin ? List.of() : scene.kinds(t);
        String sub = t == null ? Hammer.t("forge." + group + ".sub") : skin ? s.look() == Styles208.GAME ? Hammer.t("forge.skin") : name(s) : Hammer.t("forge.t." + t.id());
        d.text(sub, x + 17, y + 32, 8.5f, 0xD9F7EFE7, Font.MEDIUM);
        d.text(Hammer.t("forge.turn"), x + 17, y + h - 20, 7.6f, 0xB3F7EFE7, Font.MEDIUM);
        Forge.Mark made = skin ? mark(t.id()) : null;
        if (made != null) reforged(ui, made, x + 16, y + 45, w * 0.62f);
        // its other kinds: iron, netherite … – one style dresses them all
        if (kinds.size() > 1) {
            float by = y + h / 2 - 11;
            if (ui.iconButton("kind.back", "left", x + w - 54, y + h - 32, 22, Hammer.t("forge.kinds"))) kind(-1, kinds.size());
            if (ui.iconButton("kind.next", "right", x + w - 30, y + h - 32, 22, Hammer.t("forge.kinds"))) kind(1, kinds.size());
        }
        // on or off, all of it
        if (t != null) {
            boolean on = forge.enabled(), now = ui.toggle("on", on, x + w - Ui.TOGGLE_W - 14, y + 14);
            if (now != on) {
                forge.setEnabled(now);
                listFor = tilesFor = "";
            }
        } else {
            Module m = group.equals(HIT) ? Modules.hitColor : Modules.hitboxes;
            boolean on = m.enabled(), now = ui.toggle("on", on, x + w - Ui.TOGGLE_W - 14, y + 14);
            if (now != on) m.setEnabled(now);
        }
    }

    private void kind(int by, int n) {
        kind = Math.floorMod(kind + by, n);
        stageAt = -1;
    }

    private static String name(Styles208.Spec s) {
        return Hammer.t("forge.s." + s.style());
    }

    /** The big picture: drawn here into pixels as many times a second as the computer can take, shown pixel for pixel. */
    private void picture(Ui ui, float x, float y, float w, float h, Styles208Things.Thing t, Styles208.Spec s) {
        Draw d = ui.d;
        float unit = d.unit();
        int ph = Math.round(h * unit), pw = Math.min(Math.round(w * unit), Math.round(ph * 1.5f));
        int k = 1;
        while ((long) pw / k * (ph / k) > 330_000) k++;
        pw = Math.max(16, pw / k);
        ph = Math.max(16, ph / k);
        boolean light = "low".equals(Hammer.config().graphics) || "fps".equals(Hammer.config().graphics) || Hammer.config().turbo;
        float step = light ? 0.05f : 0.03f;
        if (stageAt < 0 || ui.time - stageAt >= step || pw != stageW || ph != stageH) {
            stageAt = ui.time;
            stageW = pw;
            stageH = ph;
            int[] px;
            if (group.equals(HIT)) px = scene.hit(pw, ph, yaw, pitch * 0.6f, ui.time, Math.round(255 * hitStrength()) << 24 | hitColor());
            else if (group.equals(BOXES)) px = scene.box(pw, ph, yaw, pitch * 0.6f, boxColor(), boxWidth(), Modules.hitboxes.corners(), true);
            else if (t != null) px = scene.draw(t, forge.enabled() ? s : null, mark(t.id()), kind, pw, ph, yaw, pitch, ui.time, false);
            else return;
            platform.setImage(STAGE, px, pw, ph);
        }
        float dw = stageW * k / unit, dh = stageH * k / unit;
        d.image(STAGE, stageW, stageH, x + (w - dw) / 2 + w * 0.04f, y + (h - dh) / 2, dw, dh, 0xFFFFFFFF);
    }

    /** Sparks of the forge rising over the stage in the colour of the look. */
    private static void embers(Ui ui, float x, float y, float w, float h, int color) {
        if (!Hammer.animations()) return;
        for (int i = 0; i < 16; i++) {
            float seed = i * 0.61803f % 1, life = (ui.time * (0.10f + 0.08f * seed) + seed * 7) % 1;
            float ex = x + w * ((seed * 13 % 1) + 0.02f * (float) Math.sin(ui.time * 1.7f + i)), ey = y + h * (1.05f - 1.1f * life), a = (float) Math.sin(life * Math.PI);
            ui.d.glow(ex, ey, 3.2f + 2 * seed, Draw.alpha(color, 0.35f * a));
            ui.d.circle(ex, ey, 0.9f, Draw.alpha(0xFFFFFFFF, 0.55f * a));
        }
    }

    private void chips(Ui ui, List<Styles208Things.Thing> all, float x, float y, float w) {
        Draw d = ui.d;
        float total = -4, size = 8;
        for (Styles208Things.Thing t : all) total += d.textWidth(Hammer.t("forge.n." + t.id()), size, Font.BOLD) + 20;
        float pad = Math.max(3.5f, Math.min(10, 10 - (total - w) / 2 / all.size()));
        for (Styles208Things.Thing t : all) {
            String label = Hammer.t("forge.n." + t.id());
            float cw = d.textWidth(label, size, Font.BOLD) + pad * 2;
            boolean sel = t.id().equals(thing), hot = ui.hover(x, y, cw, 19);
            float a = ui.hoverAnim("chip." + t.id(), hot);
            ui.mark("thing." + t.id(), x, y, cw, 19);
            if (sel) Look.chosen(d, x, y, cw, 19, 9.5f);
            else Look.tile(d, x, y, cw, 19, 9.5f, a);
            d.textIn(label, x + pad, y, 19, size, sel || forge.spec(t.id()) == null ? 0xFFFFFFFF : Theme.accentLight(), Font.BOLD);
            if (ui.click(x, y, cw, 19)) {
                platform.clickSound();
                thing = t.id();
                kind = 0;
                naming = null;
                stageAt = -1;
            }
            x += cw + 4;
        }
    }

    /** The ready looks (the game's own first) and then the player's. */
    private void looks(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        Styles208.Spec now = spec();
        List<StyleForge.Saved> saved = forge.saved();
        int n = Styles208.STYLES.size() + 1 + saved.size();
        float gap = 7, tw = (w - 6 - gap * (COLS - 1)) / COLS, th = Math.max(54, Math.min(66, tw * 0.80f));
        tilePictures(Math.max(12, Math.round((th - 20) * d.unit())), saved);
        int rows = (n + COLS - 1) / COLS;
        ui.beginScroll("looks." + thing, x - 4, y, w + 8, h, rows * (th + gap) + 2);
        for (int i = 0; i < n; i++) {
            Styles208.Style look = i == 0 ? Styles208.GAME : i <= Styles208.STYLES.size() ? Styles208.STYLES.get(i - 1) : null;
            StyleForge.Saved own = look == null ? saved.get(i - 1 - Styles208.STYLES.size()) : null;
            Styles208.Spec itsSpec = own != null ? own.spec() : null;
            boolean sel = own != null ? itsSpec.equals(now) : look == now.look() && !isSaved(now, saved);
            float tx = x + i % COLS * (tw + gap), ty = y + 2 + i / COLS * (th + gap);
            boolean hot = ui.hover(tx, ty, tw, th);
            float a = ui.hoverAnim("look." + i, hot);
            String id = own != null ? "own." + (i - 1 - Styles208.STYLES.size()) : "look." + look.id();
            ui.mark(id, tx, ty, tw, th);
            int light = own != null ? itsSpec.light() : look.light();
            if (a > 0.01f || sel) d.shadow(tx, ty, tw, th, 7, Draw.alpha(light | 0xFF000000, sel ? 0.45f : 0.35f * a));
            Look.tile(d, tx, ty, tw, th, 11, a);
            if (sel) Look.ring(d, tx, ty, tw, th, 11, Theme.accentLight());
            float side = (th - 20) * (1 + 0.08f * a);
            if (tilesReady) d.region(TILES, tileW * 8, tileH * ((n + 7) / 8), tileW * (i % 8), tileH * (i / 8), tileW, tileH, tx + (tw - side) / 2, ty + 4 + (th - 20 - side) / 2, side, side, 0xFFFFFFFF);
            String label = own != null ? own.name() : look == Styles208.GAME && Styles208Things.slotOf(thing) != null ? Hammer.t("forge.asmade") : Hammer.t("forge.s." + look.id());
            d.textCentered(d.ellipsis(label, tw - 6, 7.8f, Font.BOLD), tx + tw / 2, ty + th - 14, 7.8f, 0xFFFFFFFF, Font.BOLD);
            if (own != null && hot) {
                boolean cross = ui.hover(tx + tw - 16, ty + 3, 13, 13);
                d.rrect(tx + tw - 16, ty + 3, 13, 13, 6.5f, cross ? Theme.ERR : 0x66000000);
                d.icon("close", tx + tw - 13, ty + 6, 7, 0xFFFFFFFF);
                if (cross) ui.tooltip(Hammer.t("forge.forget"));
                if (ui.click(tx + tw - 16, ty + 3, 13, 13)) {
                    platform.clickSound();
                    forge.forget(i - 1 - Styles208.STYLES.size());
                    tilesFor = "";
                    break;
                }
            }
            if (ui.click(tx, ty, tw, th)) {
                platform.clickSound();
                if (own != null) wear(itsSpec);
                else if (look == Styles208.GAME) forge.set(thing, null);
                else wear(dressed(look, now));
                colorOf = "";
                listFor = "";
                stageAt = -1;
            }
        }
        ui.endScroll();
    }

    private static boolean isSaved(Styles208.Spec s, List<StyleForge.Saved> saved) {
        for (StyleForge.Saved o : saved) if (o.spec().equals(s)) return true;
        return false;
    }

    private int tileNext;

    /** The thing in every look, small: a few a frame, kept until another thing (or another resource pack) comes. */
    private void tilePictures(int size, List<StyleForge.Saved> saved) {
        int n = Styles208.STYLES.size() + 1 + saved.size(), rows = (n + 7) / 8;
        Styles208Things.Thing t = current();
        if (t == null) return;
        StringBuilder key = new StringBuilder(thing).append(size).append('/').append(platform.textures().generation());
        for (StyleForge.Saved s : saved) key.append(Styles208.save(s.spec()));
        Forge.Mark made = mark(thing);
        key.append(made);
        if (!key.toString().equals(tilesFor)) {
            tilesFor = key.toString();
            tileW = tileH = size;
            tiles = new int[size * 8 * size * rows];
            tilesReady = false;
            tileNext = 0;
        }
        if (tileNext >= n) return;
        long until = System.nanoTime() + 7_000_000;
        boolean flat = flat(t);
        while (tileNext < n && (System.nanoTime() < until)) {
            int i = tileNext++;
            Styles208.Spec s = i == 0 ? null : i <= Styles208.STYLES.size() ? new Styles208.Spec(Styles208.STYLES.get(i - 1).id(), -1, 0, 0, 100, false, t.extraDefault()) : saved.get(i - 1 - Styles208.STYLES.size()).spec();
            int[] px = small.draw(t, s, made, 0, size, size, flat ? 0 : -0.7f, flat ? 0 : 0.5f, 0.6f, true);
            for (int r = 0; r < size; r++) System.arraycopy(px, r * size, tiles, (i / 8 * size + r) * size * 8 + i % 8 * size, size);
        }
        platform.setImage(TILES, tiles, size * 8, size * rows);
        tilesReady = true;
    }

    // ── the colour of a hit, the hitboxes: the looks are only colours there ──

    private void colours(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        int n = Styles208.STYLES.size();
        float gap = 7, tw = (w - 6 - gap * (COLS - 1)) / COLS, th = 46;
        int now = group.equals(HIT) ? hitColor() : boxColor() & 0xFFFFFF;
        ui.beginScroll("colours", x - 4, y, w + 8, h, (n + COLS - 1) / COLS * (th + gap) + 2);
        for (int i = 0; i < n; i++) {
            Styles208.Style look = Styles208.STYLES.get(i);
            float tx = x + i % COLS * (tw + gap), ty = y + 2 + i / COLS * (th + gap);
            float a = ui.hoverAnim("c." + i, ui.hover(tx, ty, tw, th));
            boolean sel = (look.light() & 0xFFFFFF) == now;
            ui.mark("look." + look.id(), tx, ty, tw, th);
            Look.tile(d, tx, ty, tw, th, 11, a);
            if (sel) Look.ring(d, tx, ty, tw, th, 11, Theme.accentLight());
            d.glow(tx + tw / 2, ty + 17, 16 + 3 * a, Draw.alpha(look.light() | 0xFF000000, 0.55f));
            d.circle(tx + tw / 2, ty + 17, 9 + a, look.light() | 0xFF000000);
            d.textCentered(Hammer.t("forge.s." + look.id()), tx + tw / 2, ty + th - 13, 7.6f, 0xFFFFFFFF, Font.BOLD);
            if (ui.click(tx, ty, tw, th)) {
                platform.clickSound();
                color(look.light() & 0xFFFFFF);
                colorOf = "";
            }
        }
        ui.endScroll();
    }

    @SuppressWarnings("unchecked")
    private static <T extends Setting<?>> T setting(Module m, String id) {
        for (Setting<?> s : m.settings) if (s.id.equals(id)) return (T) s;
        return null;
    }

    private static int hitColor() {
        Setting.Color c = Modules.hitColor == null ? null : setting(Modules.hitColor, "color");
        return c == null ? 0xFF0000 : c.get() & 0xFFFFFF;
    }

    private static float hitStrength() {
        Setting.Slider s = Modules.hitColor == null ? null : setting(Modules.hitColor, "strength");
        return s == null ? 0.3f : s.value();
    }

    private static int boxColor() {
        Setting.Color c = setting(Modules.hitboxes, "hitbox_player_color");
        return c == null ? 0xFFFFFFFF : c.argb();
    }

    private static float boxWidth() {
        Setting.Slider s = setting(Modules.hitboxes, "hitbox_width");
        return s == null ? 1 : s.value();
    }

    /** The colour picked now goes to what is on the stage. */
    private void color(int rgb) {
        if (group.equals(HIT)) {
            Setting.Color c = setting(Modules.hitColor, "color");
            c.set(0xFF000000 | rgb);
            Modules.hitColor.setEnabled(true);
        } else if (group.equals(BOXES)) {
            Setting.Color c = setting(Modules.hitboxes, "hitbox_player_color");
            c.set(0xFF000000 | rgb);
            if (c.chroma()) c.setChroma(false);
            Modules.hitboxes.setEnabled(true);
        } else wear(spec().withColor(rgb));
        stageAt = -1;
    }

    // ── the right side: one's own ──

    private void controls(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        Look.pane(d, x, y, w, h, 14);
        float ix = x + 14, iw = w - 28, cy = y + 13;
        d.text(Hammer.t("forge.yours"), ix, cy + 0.6f, 9.8f, 0xFFFFFFFF, Font.BOLD);
        Styles208Things.Thing t = current();
        Styles208.Spec s = spec();
        // back to what it was when it was picked: the skin of the Szafa, or the game's own thing
        if (t != null && !s.equals(plain())) {
            String back = Hammer.t("forge.reset");
            float bw = d.textWidth(back, 7.6f, Font.BOLD) + 11, bx = ix + iw - bw + 2;
            boolean hot = ui.hover(bx - 3, cy - 2, bw + 6, 16);
            float a = ui.hoverAnim("reset", hot);
            int c = Draw.mix(0xCCF7EFE7, 0xFFFFFFFF, a);
            ui.mark("reset", bx - 3, cy - 2, bw + 6, 16);
            d.icon("reset", bx, cy + 2.6f, 7.4f, c);
            d.textIn(back, bx + 10, cy - 2, 16, 7.6f, c, Font.BOLD);
            if (ui.click(bx - 3, cy - 2, bw + 6, 16)) {
                platform.clickSound();
                forge.set(thing, null);
                s = spec();
                colorOf = listFor = "";
                stageAt = -1;
                say(ui, Hammer.t(t.stage() == Styles208Things.Stage.SKIN ? "forge.reset_skin" : "forge.reset_game"), false);
            }
        }
        cy += 21;
        // the colour under the marker: what is worn now, unless the player is dragging it this moment
        int now = group.equals(HIT) ? hitColor() : group.equals(BOXES) ? boxColor() & 0xFFFFFF : s.key();
        String of = thing + "/" + now;
        if (dragging != 2 && dragging != 3 && !of.equals(colorOf)) {
            colorOf = of;
            float[] hsv = Styles208.hsv(now);
            if (hsv[1] > 0.01f) hue = hsv[0];
            saturation = hsv[1];
            value = hsv[2];
        }
        float square = Math.max(48, Math.min(88, h * 0.19f));
        square(ui, ix, cy, iw, square);
        cy += square + 8;
        d.rrect(ix - 0.7f, cy - 0.7f, iw + 1.4f, 9.4f, 4.7f, 0x59FFFFFF);
        d.hueBar(ix, cy, iw, 8);
        ui.mark("hue", ix, cy, iw, 8);
        if (ui.hover(ix - 3, cy - 3, iw + 6, 14) && ui.pressed) {
            dragging = 3;
            ui.pressed = false;
        }
        if (dragging == 3) {
            hue = Math.max(0, Math.min(0.9999f, (ui.mx - ix) / iw));
            if (saturation < 0.05f) saturation = 0.8f;
            if (value < 0.2f) value = 1;
            color(Styles208.rgb(hue, saturation, value));
        }
        knob(d, ix + hue * iw, cy + 4, 6, Styles208.rgb(hue, 1, 1));
        cy += 17;
        if ((dragging == 2 || dragging == 3) && !ui.down) {
            dragging = 0;
            colorOf = "";
        }

        float button = 25, foot = t == null ? 0 : button * 2 + 8 + 12, room = y + h - foot - cy, line = 27;
        if (group.equals(HIT)) {
            Setting.Slider strong = setting(Modules.hitColor, "strength");
            cy = moduleSlider(ui, strong, "forge.strength", ix, cy, iw, line);
        } else if (group.equals(BOXES)) {
            Setting.Slider wide = setting(Modules.hitboxes, "hitbox_width");
            if (wide != null) cy = moduleSlider(ui, wide, "forge.width", ix, cy, iw, line);
            for (String id : new String[] {"hitbox_players", "hitbox_monsters", "hitbox_animals", "hitbox_target", "hitbox_look"}) {
                Setting.Bool b = setting(Modules.hitboxes, id);
                if (b == null) continue;
                d.textIn(d.ellipsis(b.label(), iw - 36, 8.2f, Font.MEDIUM), ix, cy, 18, 8.2f, 0xFFF7EFE7, Font.MEDIUM);
                boolean on = ui.toggle("box." + id, b.on(), ix + iw - Ui.TOGGLE_W, cy + 1);
                if (on != b.on()) b.set(on);
                cy += 21;
            }
            Setting.Choice shape = setting(Modules.hitboxes, "hitbox_style");
            if (shape != null) {
                int at = ui.choice("box.style", shape.labels(), shape.get(), ix, cy + 2, iw, 21);
                if (at != shape.get()) shape.set(at);
            }
        } else if (t != null) {
            boolean trail = Styles208Things.plain(t.id()).equals("sword") && Modules.swordTrail != null;
            int rows = (StyleForge.canGlow(t, platform) ? 1 : 0) + (t.stage() == Styles208Things.Stage.SPARKS ? 0 : 1) + (StyleForge.canGrow(t, platform) ? 1 : 0) + (t.extra() != null && extra(t) ? 1 : 0) + (trail ? 1 : 0);
            line = Math.max(21, Math.min(29, (room - 22) / Math.max(1, rows)));
            if (StyleForge.canGlow(t, platform)) {
                int v = slide(ui, "glow", "forge.glow", s.glow(), 0, 100, s.glow() + "%", ix, cy, iw);
                if (v != s.glow()) wear(s = s.withGlow(v));
                cy += line;
            }
            if (t.stage() != Styles208Things.Stage.SPARKS) {
                int v = slide(ui, "shine", "forge.shine", s.shine(), 0, 100, s.shine() + "%", ix, cy, iw);
                if (v != s.shine()) wear(s = s.withShine(v));
                cy += line;
            }
            if (StyleForge.canGrow(t, platform)) {
                int v = slide(ui, "size", t.stage() == Styles208Things.Stage.ITEM || t.stage() == Styles208Things.Stage.SHIELD || t.stage() == Styles208Things.Stage.SKIN ? "forge.size_hand" : "forge.size", s.size(), 50, 150, s.size() + "%", ix, cy, iw);
                if (v != s.size()) wear(s = s.withSize(Math.abs(v - 100) < 3 ? 100 : v));
                cy += line;
            }
            if (t.extra() != null && extra(t)) {
                String shown = t.id().equals("crystal") ? String.format(java.util.Locale.ROOT, "%.1fx", Styles208Scene.speed(s)) : s.extra() + "%";
                int v = slide(ui, "extra", t.extra(), s.extra(), 0, 100, shown, ix, cy, iw);
                if (v != s.extra()) wear(s = s.withExtra(t.id().equals("crystal") && Math.abs(v - 50) < 3 ? 50 : v));
                cy += line;
            }
            if (trail) {
                trail(ui, s, ix, cy, iw);
                cy += line;
            }
            if (s.look() != Styles208.GAME && t.stage() != Styles208Things.Stage.SPARKS) {
                d.textIn(Hammer.t("forge.moving"), ix, cy, 17, 8.4f, 0xFFF7EFE7, Font.MEDIUM);
                boolean on = ui.toggle("moving", s.moving(), ix + iw - Ui.TOGGLE_W, cy + 0.5f);
                if (on != s.moving()) wear(s = s.withMoving(on));
            }
        }
        if (t != null) buttons(ui, s, ix, y + h - foot, iw, button);
    }

    /** The slider of its own needs more than a picture to paint: a crystal that turns faster. */
    private boolean extra(Styles208Things.Thing t) {
        return !t.id().equals("crystal") || platform.supports(Platform.Feature.STYLE_CRYSTAL);
    }

    private int slide(Ui ui, String id, String label, float value, int min, int max, String shown, float x, float y, float w) {
        ui.d.text(Hammer.t(label), x, y, 8.4f, 0xFFF7EFE7, Font.MEDIUM);
        ui.d.textRight(shown, x + w, y, 8.4f, 0xD9F7EFE7, Font.BOLD);
        return Math.round(ui.slider(id, value, min, max, 1, x, y + 10, w));
    }

    private float moduleSlider(Ui ui, Setting.Slider s, String label, float x, float y, float w, float line) {
        ui.d.text(Hammer.t(label), x, y, 8.4f, 0xFFF7EFE7, Font.MEDIUM);
        ui.d.textRight(s.text(), x + w, y, 8.4f, 0xD9F7EFE7, Font.BOLD);
        float v = ui.slider("m." + s.id, s.value(), s.min, s.max, s.step, x, y + 10, w);
        if (Math.abs(v - s.value()) > 1e-4f) s.set(v);
        return y + line;
    }

    /** „Ślad po ciosie”: the module „Ślad miecza” in the colours of the sword's look; 0 switches it off. */
    private void trail(Ui ui, Styles208.Spec s, float x, float y, float w) {
        Setting.Slider length = setting(Modules.swordTrail, "trail_length");
        if (length == null) return;
        boolean on = Modules.swordTrail.enabled();
        int now = on ? Math.round(length.value() * 100) : 0, v = slide(ui, "trail", "forge.trail", now, 0, 100, now + "%", x, y, w);
        if (v == now) return;
        if (v < 15) {
            if (on) Modules.swordTrail.setEnabled(false);
            return;
        }
        if (!on) {
            Setting.Color a = setting(Modules.swordTrail, "trail_color"), b = setting(Modules.swordTrail, "trail_color2");
            if (a != null && b != null) {
                a.set(0xFF000000 | s.light());
                b.set(0xFF000000 | s.key());
            }
            Modules.swordTrail.setEnabled(true);
        }
        length.set(Math.max(0.3f, v / 100f));
    }

    private void square(Ui ui, float x, float y, float w, float h) {
        Draw d = ui.d;
        int pw = Math.max(8, Math.round(w * d.unit())), ph = Math.max(8, Math.round(h * d.unit()));
        if (Math.abs(squareHue - hue) > 0.001f || pw != squareW || ph != squareH) {
            squareHue = hue;
            squareW = pw;
            squareH = ph;
            int[] px = new int[pw * ph];
            float r = 8 * d.unit();
            for (int j = 0; j < ph; j++) {
                for (int i = 0; i < pw; i++) {
                    // rounded corners
                    float cx = Math.max(0, Math.max(r - i - 0.5f, i + 0.5f - (pw - r))), cy = Math.max(0, Math.max(r - j - 0.5f, j + 0.5f - (ph - r)));
                    float a = Math.max(0, Math.min(1, r - (float) Math.sqrt(cx * cx + cy * cy) + 0.5f));
                    px[j * pw + i] = Math.round(a * 255) << 24 | Styles208.rgb(hue, (float) i / (pw - 1), 1 - (float) j / (ph - 1));
                }
            }
            platform.setImage(SQUARE, px, pw, ph);
        }
        ui.mark("square", x, y, w, h);
        d.rrect(x - 0.7f, y - 0.7f, w + 1.4f, h + 1.4f, 8.7f, 0x66FFFFFF);
        d.image(SQUARE, squareW, squareH, x, y, w, h, 0xFFFFFFFF);
        if (ui.hover(x - 2, y - 2, w + 4, h + 4) && ui.pressed) {
            dragging = 2;
            ui.pressed = false;
        }
        if (dragging == 2) {
            saturation = Math.max(0, Math.min(1, (ui.mx - x) / w));
            value = Math.max(0, Math.min(1, 1 - (ui.my - y) / h));
            color(Styles208.rgb(hue, saturation, value));
        }
        knob(d, x + saturation * w, y + (1 - value) * h, 5.5f, Styles208.rgb(hue, saturation, value));
    }

    private static void knob(Draw d, float x, float y, float r, int rgb) {
        d.glow(x, y, r * 2, 0x66000000);
        d.circle(x, y, r, 0xFFFFFFFF);
        d.circle(x, y, r - 1.8f, rgb | 0xFF000000);
    }

    private void buttons(Ui ui, Styles208.Spec s, float x, float y, float w, float h) {
        boolean plain = s.equals(plain());
        if (naming != null) {
            naming = ui.textField("name", naming, Hammer.t("forge.name"), null, x, y, w - h - 4, h);
            if (naming.length() > 20) naming = naming.substring(0, 20);
            boolean enter = ui.keyPressed(Input.KEY_ENTER);
            if (ui.button("name.ok", "", "check", x + w - h, y, h, h, Ui.Style.PRIMARY) || enter) {
                boolean kept = forge.save(naming, thing, s);
                say(ui, Hammer.t(kept ? "forge.saved" : "forge.full"), !kept);
                naming = null;
                tilesFor = "";
                ui.scrollTo("looks." + thing, 9999, false);
            }
        } else if (ui.button("save", Hammer.t("forge.save"), "save", x, y, w, h, Ui.Style.HERO, !plain)) {
            naming = "";
            ui.focus("name");
        }
        y += h + 8;
        if (ui.button("send", Hammer.t("forge.send"), "send", x, y, w - h - 4, h, Ui.Style.SECONDARY, !plain)) {
            platform.setClipboard(Styles208.code(thing, s));
            say(ui, Hammer.t("forge.sent"), false);
        }
        if (ui.button("paste", "", "paste", x + w - h, y, h, h, Ui.Style.SECONDARY)) paste(ui);
        if (ui.hover(x + w - h, y, h, h)) ui.tooltip(Hammer.t("forge.paste"));
    }

    private void paste(Ui ui) {
        Styles208.Read r = Styles208.read(platform.clipboard());
        Styles208Things.Thing t = r == null ? null : Styles208Things.thing(r.slot());
        if (t == null || !things(t.group()).contains(t)) {
            say(ui, Hammer.t(r == null ? "forge.nocode" : "forge.notthere"), true);
            return;
        }
        // (a style for the sword goes onto the sword that is in the hand: the skin of the Szafa, when one is worn)
        if (!Styles208Things.plain(thing).equals(t.id())) thing = first(t.group(), t.id());
        group = t.group();
        kind = 0;
        wear(r.spec());
        colorOf = tilesFor = "";
        say(ui, Hammer.t("forge.pasted", Hammer.t("forge.n." + t.id()), name(r.spec())), false);
    }

    private void say(Ui ui, String text, boolean wrong) {
        said = text;
        bad = wrong;
        saidAt = ui.time;
    }

    private void word(Ui ui, float cx, float y) {
        float age = ui.time - saidAt;
        if (said == null || age > 3.6f) return;
        Draw d = ui.d;
        float a = Math.min(1, age / 0.16f) * Math.min(1, (3.6f - age) / 0.4f), w = d.textWidth(said, 8.6f, Font.BOLD) + 40, x = cx - w / 2;
        y -= (1 - a) * 6;
        int c = bad ? Theme.ERR : Theme.OK;
        d.shadow(x, y, w, 26, 10, Draw.alpha(0xFF000000, 0.5f * a));
        d.panel(x, y, w, 26, 13, Draw.alpha(0xFF17110B, 0.96f * a), Draw.alpha(c, 0.8f * a));
        d.icon(bad ? "error" : "ok", x + 11, y + 7.5f, 11, Draw.alpha(c, a));
        d.textIn(said, x + 28, y, 26, 8.6f, Draw.alpha(0xFFFFFFFF, a), Font.BOLD);
    }

    @Override
    public boolean escape() {
        if (naming != null) {
            naming = null;
            return false;
        }
        return true;
    }

    @Override
    public void closed() {
        dragging = 0;
    }

    /**
     * What this screen is made of: Hammer Client's glass ({@link Glass}, as the player set it) – or, in the look „Klasyczny”,
     * warm dark panels with a light edge.
     */
    private static final class Look {
        /** The window. */
        static void panel(Draw d, float x, float y, float w, float h, float r) {
            if (Glass.on()) {
                Glass.panel(d, x, y, w, h, r, 1);
                return;
            }
            d.shadow(x, y + 3, w, h, 24, 0x80000000);
            d.rrect(x, y, w, h, r, 0x5CFFFFFF);
            d.rrect(x + 1, y + 1, w - 2, h - 2, r - 1, 0xD62A1D1A);
            d.rgradient(x + 1, y + 1, w - 2, h - 2, r - 1, 0x2EFFE6D2, 0x0AFFB070);
            d.fill(x + r, y, w - 2 * r, 1, 0x80FFFFFF);
        }

        /** A lighter sheet lying on the window. */
        static void pane(Draw d, float x, float y, float w, float h, float r) {
            if (Glass.on()) {
                Glass.pane(d, x, y, w, h, r, 1);
                return;
            }
            d.rrect(x, y, w, h, r, 0x3DFFFFFF);
            d.rrect(x + 1, y + 1, w - 2, h - 2, r - 1, 0xB3241A18);
            d.rgradient(x + 1, y + 1, w - 2, h - 2, r - 1, 0x26FFFFFF, 0x08FFFFFF);
            d.fill(x + r, y, w - 2 * r, 1, 0x4DFFFFFF);
        }

        static void tile(Draw d, float x, float y, float w, float h, float r, float hot) {
            if (Glass.on()) {
                Glass.tile(d, x, y, w, h, r, hot, 0);
                return;
            }
            d.rrect(x, y, w, h, r, Draw.alpha(0xFFFFFFFF, 0.20f + 0.18f * hot));
            d.rrect(x + 1, y + 1, w - 2, h - 2, r - 1, 0xA62B201F);
            d.rgradient(x + 1, y + 1, w - 2, h - 2, r - 1, Draw.alpha(0xFFFFFFFF, 0.15f + 0.10f * hot), Draw.alpha(0xFFFFFFFF, 0.03f + 0.05f * hot));
        }

        /** What is picked, in the player's accent. */
        static void chosen(Draw d, float x, float y, float w, float h, float r) {
            d.shadow(x, y + 1, w, h, 7, Draw.alpha(Theme.accent(), 0.35f));
            if (Glass.on()) {
                Glass.tile(d, x, y, w, h, r, 0, 1);
                return;
            }
            d.rrect(x, y, w, h, r, Draw.alpha(Theme.accentLight(), 0.95f));
            d.rgradient(x + 1, y + 1, w - 2, h - 2, r - 1, Draw.mix(Theme.accent(), 0xFFFFFFFF, 0.10f), Draw.mix(Theme.accentDark(), 0xFF7A3A10, 0.35f));
        }

        static void ring(Draw d, float x, float y, float w, float h, float r, int argb) {
            if (Glass.on()) {
                d.frame(x - 0.5f, y - 0.5f, w + 1, h + 1, Glass.round(r), 1.5f, argb);
                return;
            }
            d.frame(x, y, w, h, r * 0.62f, 1.6f, argb);
            // the corners the frame leaves open
            float o = r * 0.36f;
            for (int i = 0; i < 4; i++) d.circle(i % 2 == 0 ? x + o : x + w - o, i < 2 ? y + o : y + h - o, 1.1f, argb);
        }
    }
}
