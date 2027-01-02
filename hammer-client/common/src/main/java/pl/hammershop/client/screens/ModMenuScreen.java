package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.MenuStyle;
import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.PanelHeader;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.SkyModule;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * „Hammer Mody” (right Shift): one window of glass. On the left the categories, „Kuźnia stylów”, „Styl szkła” and the
 * client's own settings; in the middle the modules of a category as calm tiles with a switch; on the right a pane with the
 * settings of the module that was clicked – or, while none is, the quick settings of the glass. Modules that show pictures
 * (skies, moods, entrances, graffiti, the song) take the middle and the pane together. The search goes through every module,
 * whatever category is open; a star makes a module a favourite: its own entry on the left, and a quick switch on the pause menu.
 */
public class ModMenuScreen extends UiScreen {
    private static final String FAVORITES = "favorites", GLASS = "glass", SETTINGS = "settings", FORGE = "forge";
    private static final String[] TABS = {FAVORITES, "hud", "combat", "gameplay", "visual", "world", "music", "performance"};
    private static final String[] TAB_ICONS = {"star", "hud", "attack", "gamepad", "palette", "world", "music", "rocket"};
    /** The panel opens where it was left (until the game is closed). */
    private static String lastTab = "hud";

    private String tab = lastTab;
    private String search = "";
    private Module editing;
    /** When the "this needs Hammer+" note was last asked for (screen time). */
    private float plusHintAt = -10f;
    /** The last locked thing clicked is bought in the launcher's shop (Hammer+ does not give it) – the hint says so. */
    private boolean plusHintShop;
    private float clientHeight = 620;
    private float glassHeight = 420;

    public ModMenuScreen() {
        if (FAVORITES.equals(tab) && count(FAVORITES) == 0) tab = "hud";
    }

    /** The panel opened on its own settings (accent, profiles, menus, keys). */
    public static ModMenuScreen settings() {
        ModMenuScreen s = new ModMenuScreen();
        s.tab = SETTINGS;
        return s;
    }

    /** The panel opened on „Styl szkła”. */
    public static ModMenuScreen glass() {
        ModMenuScreen s = new ModMenuScreen();
        s.tab = GLASS;
        return s;
    }

    /** Opens straight on one module's settings (right click in the HUD editor). */
    public ModMenuScreen(Module module) {
        this.editing = module;
        this.tab = module.category.id;
    }

    @Override
    public boolean escape() {
        Platform p = Hammer.platform();
        if (p.capturingKey() != null) {
            p.captureKey(null);
            return false;
        }
        if (editing != null) {
            editing = null;
            return false;
        }
        return true;
    }

    @Override
    public void closed() {
        Hammer.platform().captureKey(null);
    }

    /** On glass the world stays sharp round the window – only what lies behind the glass is blurred. */
    @Override
    public boolean blursWorld() {
        return !Glass.on();
    }

    /** „Styl szkła” shows its samples where the HUD would be. */
    @Override
    public boolean hidesHud() {
        return GLASS.equals(tab);
    }

    private static final float SIDE = 142, PANE = 206, GAP = 12;

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        boolean inWorld = Hammer.game().inWorld();
        float in = ui.enter(0f, 0.3f);
        if (inWorld) {
            Backdrop.dim(ui, 0.62f * in);
            if (Christmas.on()) Christmas.snow(ui, in);
        } else Backdrop.menu(ui, false);

        boolean glassPage = GLASS.equals(tab);
        float full = Math.min(780, ui.w - 32);
        float ph = Math.min(444, ui.h - 28);
        // on the page „Styl szkła” the window is narrower: beside it stand samples, right over the world
        float pw = glassPage ? Math.min(full, SIDE + 330) : full;
        float px = (ui.w - full) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;

        if (!Glass.on()) d.shadow(px, py, pw, ph, 22, 0x99000000);
        Aura.panel(ui, px, py, pw, ph, 16, in);
        d.panel(px, py, pw, ph, 16, Draw.alpha(Theme.PANEL, in), Theme.LINE_STRONG);
        if (!Glass.on()) {
            // sidebar plate
            d.rrect(px + 1, py + 1, SIDE, ph - 2, 15, Theme.WELL);
            d.fill(px + SIDE - 14, py + 1, 15, ph - 2, Theme.WELL);
            d.fill(px + SIDE, py + 1, 1, ph - 2, Theme.LINE);
        }

        sidebar(ui, px, py, ph);

        float cx = px + SIDE + GAP;
        float cw = pw - SIDE - 2 * GAP;
        if (SETTINGS.equals(tab)) clientSettings(ui, cx, py, cw, ph);
        else if (glassPage) {
            glassPage(ui, cx, py, cw, ph);
            float rest = px + full - (px + pw) - GAP;
            if (rest > 120) GlassSamples.draw(ui, px + pw + GAP, py, rest, ph, in);
        } else if (editing != null && wide(editing)) moduleSettings(ui, cx, py + GAP, cw, ph - 2 * GAP, true);
        else {
            float gw = cw - PANE - GAP;
            grid(ui, cx, py, gw, ph);
            float sx = cx + gw + GAP, sy = py + GAP, sh = ph - 2 * GAP;
            // the pane is a film of light on the window; without glass a darker card
            if (Glass.on()) Glass.pane(d, sx, sy, PANE, sh, 13, 1f);
            else d.panel(sx, sy, PANE, sh, 11, Theme.CARD, Theme.LINE);
            if (editing != null) moduleSettings(ui, sx + 12, sy, PANE - 24, sh, false);
            else quickGlass(ui, sx + 12, sy, PANE - 24, sh);
        }

        Aura.edge(ui, px, py, pw, ph, 16, in * (Glass.on() ? 0.7f : 1f));
        // the way out without Esc
        float xw = 18, xx = SETTINGS.equals(tab) || glassPage || editing != null && wide(editing) ? px + pw - GAP - xw : px + pw - GAP - 8 - xw;
        if (ui.iconButton("close", "close", xx, py + GAP + 8, xw, Hammer.t("menu.close"))) {
            Hammer.back(this);
            return;
        }

        // "this needs Hammer+" – shown for a moment after a locked option was clicked
        float age = ui.time - plusHintAt;
        if (age < 3.4f) {
            float a = Math.min(1f, age / 0.18f) * Math.min(1f, (3.4f - age) / 0.4f);
            String text = Hammer.t(plusHintShop ? "plus.shop" : "plus.locked");
            float tw = d.textWidth(text, 8.5f, Font.BOLD) + 44;
            float tx = px + SIDE + (pw - SIDE - tw) / 2f;
            float ty = py + ph - 46 - (1 - a) * 6;
            d.shadow(tx, ty, tw, 26, 10, Draw.alpha(0xFF000000, 0.5f * a));
            d.rrect(tx, ty, tw, 26, 13, Draw.alpha(0xFF241A08, 0.97f * a));
            d.frame(tx, ty, tw, 26, 13, 1, Draw.alpha(PlusBadge.GOLD, 0.75f * a));
            d.icon(plusHintShop ? "store" : "crown", tx + 12, ty + 7.5f, 11, Draw.alpha(PlusBadge.GOLD, a));
            d.textIn(text, tx + 30, ty, 26, 8.5f, Draw.alpha(PlusBadge.GOLD_LIGHT, a), Font.BOLD);
        }
    }

    private void plusHint(Ui ui) {
        plusHint(ui, false);
    }

    /** `shop`: the thing is bought in the launcher's shop – Hammer+ does not give it (it is not in its set). */
    private void plusHint(Ui ui, boolean shop) {
        plusHintShop = shop;
        plusHintAt = ui.time;
        Hammer.platform().clickSound();
    }

    // ───────────── the left side ─────────────

    private void sidebar(Ui ui, float px, float py, float ph) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        Aura.halo(ui, px + 26, py + 26, 26, 1f, false);
        d.logo(px + 14, py + 14, 25, 0xFFFFFFFF);
        d.text(Hammer.t("title.mods"), px + 45, py + 14.5f, 11, Theme.TEXT, Font.BOLD);
        float vx = px + 45;
        if (Hammer.plus()) vx += PlusBadge.draw(d, vx, py + 28.5f, 9, 1f) + 5;
        d.text(d.ellipsis(Hammer.version() + "  ·  " + Hammer.platform().minecraftVersion(), px + SIDE - 6 - vx, 6.6f, Font.MEDIUM), vx, py + 29, 6.6f, Theme.DIM, Font.MEDIUM);

        // everything has its place, also in the lowest window: the rows share the room that is left
        int rows = 3 + (Hammer.styleForge() ? 1 : 0) - 1;
        for (String id : TABS) if (shownTab(id)) rows++;
        float top = py + 48, foot = 66, row = Math.min(25, (ph - 48 - foot - 9) / rows);
        float y = top;
        for (int i = 0; i < TABS.length; i++) {
            if (!shownTab(TABS[i])) continue;
            entry(ui, TABS[i], TAB_ICONS[i], tabLabel(TABS[i]), px, y, row);
            y += row;
        }
        d.fill(px + 16, y + 4, SIDE - 30, 1, Theme.LINE);
        y += 9;
        if (Hammer.styleForge()) {
            entry(ui, FORGE, "brush", Hammer.t("menu.style_forge"), px, y, row);
            y += row;
        }
        entry(ui, GLASS, "drop", Hammer.t("menu.glass"), px, y, row);
        y += row;
        entry(ui, SETTINGS, "gear", Hammer.t("menu.settings"), px, y, row);

        // bottom: profile + HUD editor
        List<String> keys = new ArrayList<>(cfg.profiles.keySet());
        String[] names = new String[keys.size()];
        for (int i = 0; i < names.length; i++) names[i] = cfg.profiles.get(keys.get(i)).name;
        int cur = Math.max(0, keys.indexOf(cfg.profile));
        int chosen = ui.choice("profile", names, cur, px + 12, py + ph - 62, SIDE - 20, 20);
        if (chosen != cur) switchProfile(keys.get(chosen));
        if (ui.hover(px + 12, py + ph - 62, SIDE - 20, 20)) ui.tooltip(Hammer.t("menu.profile.tip"));
        if (ui.button("edit_hud", Hammer.t("menu.edit_hud"), "move", px + 12, py + ph - 38, SIDE - 20, 26, Ui.Style.HERO)) {
            HudEditorScreen s = new HudEditorScreen();
            s.parent = this;
            Hammer.open(s);
        }
    }

    /** A category with no modules on this game version (Świat on 1.8.9) is left out, and the favourites while there are none. */
    private boolean shownTab(String id) {
        return count(id) > 0 || id.equals(FAVORITES) && id.equals(tab);
    }

    private void entry(Ui ui, String id, String icon, String label, float px, float y, float row) {
        Draw d = ui.d;
        float x = px + 10, w = SIDE - 18, h = row - 2;
        boolean sel = id.equals(tab), hot = ui.hover(x, y, w, h);
        ui.mark("tab." + id, x, y, w, h);
        float a = ui.hoverAnim("tab." + id, hot), s = ui.anim("tabon." + id, sel ? 1f : 0f, 16f);
        if (Glass.on()) {
            if (s > 0.01f) d.shadow(x, y + 1, w, h, 6, Draw.alpha(Theme.accent(), 0.24f * s));
            if (s > 0.01f || a > 0.01f) Glass.tile(d, x, y, w, h, 8.5f, a, s, Math.max(s, a * 0.8f));
        } else if (sel) {
            d.glow(x + 2, y + h / 2, 20, Draw.alpha(Theme.accent(), 0.30f));
            d.rrect(x, y, w, h, 7, Draw.alpha(Theme.accent(), 0.16f));
            d.rrect(x, y + 5, 2.5f, h - 10, 1.2f, Theme.accent());
        } else d.rrect(x, y, w, h, 7, Draw.alpha(0xFFFFFFFF, 0.05f * a));
        int c = Draw.mix(Glass.on() ? 0xF0FFF6EC : Theme.MUTED, Theme.TEXT, Math.max(a, s));
        d.icon(icon, x + 9, y + (h - 11) / 2f, 11, !Glass.on() && sel ? Theme.accent() : id.equals(FAVORITES) ? PlusBadge.GOLD : c);
        d.textIn(label, x + 27, y, h, 8.8f, c, sel ? Font.BOLD : Font.MEDIUM);
        if (ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            if (id.equals(FORGE)) {
                Hammer.openStyleForge();
                return;
            }
            tab = id;
            if (!id.equals(SETTINGS) && !id.equals(GLASS)) lastTab = id;
            editing = null;
            search = "";
            ui.resetScroll("grid");
        }
    }

    private static void switchProfile(String key) {
        Hammer.switchProfile(key);
    }

    /** The first servers of a list and how many more ("a, b, c +2"). */
    static String serverList(List<String> servers) {
        if (Hammer.streamerServer()) return Hammer.t("streamer.hidden") + (servers.size() > 1 ? " (" + servers.size() + ")" : "");
        int shown = Math.min(3, servers.size());
        String s = String.join(", ", servers.subList(0, shown));
        return servers.size() > shown ? s + " +" + (servers.size() - shown) : s;
    }

    /** A long server address shortened for a settings row. */
    static String ellipsisHost(String host) {
        if (Hammer.streamerServer()) return Hammer.t("summary.hidden_server");
        return host.length() > 32 ? host.substring(0, 31) + "…" : host;
    }

    private static String tabLabel(String id) {
        return switch (id) {
            case FAVORITES -> Hammer.t("menu.favorites");
            case SETTINGS -> Hammer.t("menu.settings");
            default -> Hammer.t("category." + id);
        };
    }

    private static boolean inTab(Module m, String tab) {
        return tab.equals(FAVORITES) ? m.favorite() : m.category.id.equals(tab) || m.also != null && m.also.id.equals(tab);
    }

    private static int count(String tab) {
        int n = 0;
        for (Module m : Modules.ALL) if (inTab(m, tab)) n++;
        return n;
    }

    // ───────────── the modules ─────────────

    /** The modules shown now: those of the category – or, while something is searched for, of all of them (names first). */
    private List<Module> visible() {
        String q = plain(search);
        List<Module> list = new ArrayList<>();
        if (q.isEmpty()) {
            for (Module m : Modules.ALL) if (inTab(m, tab)) list.add(m);
            return list;
        }
        for (Module m : Modules.ALL) if (plain(m.name()).contains(q)) list.add(m);
        for (Module m : Modules.ALL) if (!list.contains(m) && plain(m.description()).contains(q)) list.add(m);
        return list;
    }

    /** Lower case without the Polish marks: „zwierze” finds „Zwierzę”. */
    static String plain(String text) {
        String s = java.text.Normalizer.normalize(text.trim().toLowerCase(Locale.ROOT), java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return s.replace('ł', 'l');
    }

    private static final float TILE = 31, TILE_GAP = 6.5f;

    private void grid(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        List<Module> list = visible();
        int on = 0;
        for (Module m : list) if (m.enabled()) on++;
        boolean searching = !search.trim().isEmpty();
        d.text(searching ? Hammer.t("menu.found") : tabLabel(tab), x + 2, py + 15, 16.5f, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("menu.on_of", on, list.size()), x + 2, py + 35.5f, 8, Theme.MUTED, Font.MEDIUM);
        String before = search;
        float fieldW = Math.min(150, w * 0.42f);
        search = ui.textField("search", search, Hammer.t("menu.search"), "search", x + w - fieldW, py + 19, fieldW, 22);
        if (!before.equals(search)) ui.resetScroll("grid");

        float top = py + 53;
        float height = ph - 53 - GAP;
        int cols = w >= 320 ? 2 : 1;
        float tileW = (w - TILE_GAP * (cols - 1)) / cols;
        int rows = (list.size() + cols - 1) / cols;
        if (list.isEmpty()) {
            d.icon(searching ? "search" : "star", x + w / 2f - 12, top + height / 2f - 34, 24, Theme.DIM);
            d.textCentered(Hammer.t(searching || !tab.equals(FAVORITES) ? "menu.nothing" : "menu.no_favorites"), x + w / 2f, top + height / 2f, 10, Theme.MUTED, Font.BOLD);
            return;
        }
        ui.beginScroll("grid", x - 4, top, w + 9, height, rows * (TILE + TILE_GAP) - TILE_GAP + 6);
        for (int i = 0; i < list.size(); i++) {
            float ty = top + 2 + (i / cols) * (TILE + TILE_GAP);
            if (ty - ui.scrolled("grid") > top + height || ty + TILE - ui.scrolled("grid") < top) continue; // out of sight
            tile(ui, list.get(i), x + (i % cols) * (tileW + TILE_GAP), ty, tileW, TILE);
        }
        ui.endScroll();
    }

    /** One module: its icon, its name, a switch. A click on the tile opens its settings on the right. */
    private void tile(Ui ui, Module m, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean on = m.enabled(), open = m == editing, hot = ui.hover(x, y, w, h), fav = m.favorite();
        ui.mark("gear." + m.id, x, y, w - 44, h);
        float a = ui.hoverAnim("card." + m.id, hot || open), e = ui.anim("cardon." + m.id, on ? 1f : 0f, 14f);
        if (Glass.on()) Glass.tile(d, x, y, w, h, 9.5f, a, e);
        else d.panel(x, y, w, h, 9, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Draw.mix(Theme.LINE, Theme.LINE_STRONG, a), Theme.accent(), e * 0.75f));
        if (open) d.frame(x - 0.5f, y - 0.5f, w + 1, h + 1, Glass.round(10), 1.2f, Theme.accentLight());
        int ink = Glass.on() ? 0xFFFFF8F0 : Draw.mix(Theme.accent(), Theme.TEXT, 0.25f);
        d.icon(m.icon, x + 10, y + (h - 12.5f) / 2f, 12.5f, ink);
        float tx = x + 30, tw = 30 * TOGGLE, right = x + w - 9 - tw;
        // the star: lit on a favourite, a hint under the mouse on the others
        float sx = right - 17, room = right - 5 - tx - (fav || hot ? 13 : 0);
        float size = d.textWidth(m.name(), 8.8f, Font.MEDIUM) <= room ? 8.8f : 7.9f;
        String name = d.ellipsis(m.name(), room, size, Font.MEDIUM);
        if (Glass.on()) d.textIn(name, tx + 0.4f, y + 0.7f, h, size, 0x6612060E, Font.MEDIUM);
        d.textIn(name, tx, y, h, size, Theme.TEXT, Font.MEDIUM);
        ui.mark("fav." + m.id, sx, y + 8, 14, 15);
        if (fav || hot) {
            boolean starHot = ui.hover(sx, y + 6, 14, h - 12);
            float sa = ui.hoverAnim("fav." + m.id, starHot);
            d.icon("star", sx + 2.5f, y + (h - 9) / 2f, 9, fav ? PlusBadge.GOLD : Draw.alpha(Theme.TEXT, 0.38f + 0.5f * sa));
            if (starHot) ui.tooltip(Hammer.t(fav ? "menu.unstar" : "menu.star"));
            if (ui.click(sx, y + 6, 14, h - 12)) {
                Hammer.platform().clickSound();
                m.setFavorite(!fav);
            }
        }
        boolean now = ui.toggle("toggle." + m.id, on, right, y + (h - 16 * TOGGLE) / 2f, TOGGLE);
        if (now != on) m.setEnabled(now);
        if (hot && !name.equals(m.name()) && ui.mx < right - 20) ui.tooltip(m.name());
        if (ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            if (m == Modules.styleForge) Hammer.openStyleForge(); // (its settings are a window of their own)
            else editing = open ? null : m;
            ui.resetScroll("settings");
            ui.st.closePopup();
        }
    }

    private static final float TOGGLE = 0.78f;

    // ───────────── one module's settings ─────────────

    /** The module shows pictures: it gets the room of the tiles and the pane together. */
    private static boolean wide(Module m) {
        return m instanceof SkyModule || m instanceof PanelHeader;
    }

    private void moduleSettings(Ui ui, float x, float y0, float w, float h, boolean wide) {
        Draw d = ui.d;
        Module m = editing;
        float y = y0 + 8;
        if (ui.iconButton("back", "back", x - 2, y, 18, Hammer.t("menu.back"))) {
            editing = null;
            return;
        }
        boolean on = m.enabled();
        if (wide) {
            d.rrect(x + 24, y - 3, 24, 24, 7.5f, on ? Theme.accent() : Draw.alpha(Theme.accent(), 0.22f));
            d.icon(m.icon, x + 30, y + 3, 12, on ? Theme.INK : Theme.accentLight());
            d.text(m.name(), x + 56, y - 4, 13, Theme.TEXT, Font.BOLD);
            d.text(d.ellipsis(m.description(), w - 56 - 70, 8, Font.MEDIUM), x + 56, y + 12, 8, Theme.MUTED, Font.MEDIUM);
            boolean now = ui.toggle("toggle." + m.id, on, x + w - Ui.TOGGLE_W - 28, y + 1);
            if (now != on) m.setEnabled(now);
            y += 32;
        } else {
            // (the X of the window stands at the right end of this line)
            float tw = 30 * TOGGLE;
            boolean now = ui.toggle("toggle." + m.id, on, x + w - 22 - tw, y + 2.8f, TOGGLE);
            if (now != on) m.setEnabled(now);
            y += 25;
            float nameSize = d.textWidth(m.name(), 12.5f, Font.BOLD) <= w - 26 ? 12.5f : 10;
            d.icon(m.icon, x, y + 1, 13, Theme.accentLight());
            d.text(d.ellipsis(m.name(), w - 20, nameSize, Font.BOLD), x + 20, y, nameSize, Theme.TEXT, Font.BOLD);
            y += 19;
            for (String line : d.wrap(m.description(), w, 7.7f, Font.MEDIUM, 3)) {
                d.text(line, x, y, 7.7f, Theme.MUTED, Font.MEDIUM);
                y += 10.4f;
            }
            y += 5;
        }

        SkyModule sky = m instanceof SkyModule sm ? sm : null;
        PanelHeader head = m instanceof PanelHeader hp ? hp : null;
        float foot = 34, top = y, height = y0 + h - foot - y;
        List<String> note = m.note() == null ? List.of() : d.wrap(m.note(), w - 26, 7.6f, Font.MEDIUM, wide ? 2 : 5);
        float noteH = note.isEmpty() ? 0 : 10 + note.size() * 10;
        float content = noteH + (note.isEmpty() ? 0 : 7) + 4;
        for (Setting<?> s : m.settings) if (shown(s) && (sky == null || s != sky.choice())) content += (s.section != null ? SECTION_H : 0) + rowHeight(d, s, sky, w);
        if (sky != null) content += skyGridHeight(w) + 8;
        if (head != null) content += head.headerHeight(w) + 8;
        ui.beginScroll("settings", x - 4, top, w + 10, height, content);
        y = top + 1;
        if (!note.isEmpty()) {
            d.rrect(x, y, w, noteH, 7, Draw.alpha(Theme.accent(), Glass.on() ? 0.24f : 0.10f));
            d.frame(x, y, w, noteH, 7, 0.7f, Draw.alpha(Theme.accentLight(), 0.45f));
            d.icon("info", x + 8, y + (noteH - 9) / 2f, 9, Theme.accentLight());
            for (int i = 0; i < note.size(); i++) d.text(note.get(i), x + 22, y + 5 + i * 10, 7.6f, Glass.on() ? Theme.TEXT : Theme.accentLight(), Font.MEDIUM);
            y += noteH + 7;
        }
        if (sky != null) {
            skyGrid(ui, sky, x, y, w);
            y += skyGridHeight(w) + 8;
        }
        if (head != null) {
            head.header(ui, x, y, w);
            y += head.headerHeight(w) + 8;
        }
        for (Setting<?> s : m.settings) {
            if (sky != null && s == sky.choice() || !shown(s)) continue; // (the pictures above are the choice)
            if (s.section != null) {
                d.fill(x + 2, y + SECTION_H - 8, w - 4, 1, Draw.alpha(Theme.accentLight(), 0.22f));
                section(d, Hammer.t("setting." + s.section), x, y);
                y += SECTION_H;
            }
            float rh = rowHeight(d, s, sky, w);
            if (sky != null && s == sky.paletteChoice()) paletteRow(ui, sky, x, y, w, rh - 4);
            else settingRow(ui, s, x, y, w, rh - 4);
            y += rh;
        }
        if (m.settings.isEmpty() && note.isEmpty()) d.text(Hammer.t("menu.no_options"), x, y + 6, 8, Theme.DIM, Font.MEDIUM);
        ui.endScroll();
        foot(ui, m, x, y0 + h - foot + 6, w);
    }

    /** Under the settings: back to the defaults, and the module's own places – the HUD editor, its screen, the drawing board. */
    private void foot(Ui ui, Module m, float x, float y, float w) {
        float bh = 21, bw = Math.min(170, w);
        if (ui.iconButton("reset", "reset", x, y, bh, Hammer.t("menu.reset"))) {
            m.resetSettings();
            if (m instanceof HudModule hm) hm.resetPosition();
            ui.st.closePopup();
        }
        float left = x + bh + 6, room = w - bh - 6;
        // modules that open a screen of their own: the same button the key gives
        String open = m == Modules.photo ? "photo.open" : m == Modules.summary ? "summary.open" : m == Modules.todo ? "todo.open" : m == Modules.fpsGuard ? "tuner.open" : null;
        boolean place = m instanceof HudModule, draws = m instanceof pl.hammershop.client.module.feature.Crosshair;
        int buttons = (place ? 1 : 0) + (open != null ? 1 : 0) + (draws ? 1 : 0);
        if (buttons == 0) return;
        float each = Math.min(bw, (room - 6 * (buttons - 1)) / buttons), bx = x + w - each;
        if (place) {
            if (ui.button("place", Hammer.t("menu.place"), "move", bx, y, each, bh, Ui.Style.PRIMARY)) {
                HudEditorScreen s = new HudEditorScreen();
                s.parent = this;
                Hammer.open(s);
            }
            bx -= each + 6;
        }
        if (open != null && ui.button("open", Hammer.t(open), m.icon, Math.max(left, bx), y, each, bh, place ? Ui.Style.SECONDARY : Ui.Style.PRIMARY, Hammer.game().inWorld() && (m.enabled() || m == Modules.fpsGuard))) {
            UiScreen s = m == Modules.photo ? new PhotoScreen() : m == Modules.summary ? new SessionScreen() : m == Modules.fpsGuard ? new TuneScreen(null) : new TodoScreen();
            if (m != Modules.photo) s.parent = this; // photo mode goes straight back to the game
            Hammer.open(s);
        }
        if (draws) {
            boolean plus = Hammer.plus();
            if (ui.button("draw", Hammer.t("crosshair.draw"), plus ? "brush" : "lock", bx, y, each, bh, Ui.Style.PRIMARY)) {
                if (!plus) plusHint(ui);
                else {
                    CrosshairEditorScreen s = new CrosshairEditorScreen((pl.hammershop.client.module.feature.Crosshair) m);
                    s.parent = this;
                    Hammer.open(s);
                }
            }
        }
    }

    /** The height of a heading above a group of options. */
    private static final float SECTION_H = 24;

    private static boolean shown(Setting<?> s) {
        return s.shown == null || s.shown.getAsBoolean();
    }

    /** A wide list writes an option in one line; the narrow pane puts sliders, lists and texts under their names. */
    private static boolean stacked(Setting<?> s, float w) {
        return w < 300 && (s instanceof Setting.Slider || s instanceof Setting.Choice || s instanceof Setting.Text) && (!s.premium || Hammer.plus());
    }

    private static float rowHeight(Draw d, Setting<?> s, SkyModule sky, float w) {
        if (sky != null && s == sky.paletteChoice()) return 32;
        if (stacked(s, w)) return s instanceof Setting.Slider ? 34 : 42;
        if (w >= 300) return 30;
        return d.wrap(s.label(), w - 58, 8.2f, Font.MEDIUM, 2).size() > 1 ? 34 : 27;
    }

    /** One option: its name and what changes it. */
    private void settingRow(Ui ui, Setting<?> s, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean hot = ui.hover(x, y, w, h), narrow = stacked(s, w);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.11f : Glass.on() ? 0.055f : 0.03f));
        String id = "set." + s.module.id + "." + s.id;
        float pad = 9, left = x + pad, right = x + w - pad;
        if (narrow) d.text(d.ellipsis(s.label(), w - 2 * pad - (s instanceof Setting.Slider ? 38 : 0), 8.2f, Font.MEDIUM), left, y + 5, 8.2f, Theme.TEXT, Font.MEDIUM);
        else {
            List<String> name = d.wrap(s.label(), w - 2 * pad - 40, 8.2f, Font.MEDIUM, 2);
            if (w >= 300) name = List.of(d.ellipsis(s.label(), w * 0.52f, 8.4f, Font.MEDIUM));
            for (int i = 0; i < name.size(); i++) d.textIn(name.get(i), left, y + (i - (name.size() - 1) / 2f) * 9.8f, h, 8.3f, Theme.TEXT, Font.MEDIUM);
        }
        if (s.premium && !Hammer.plus()) {
            PlusBadge.lock(d, right + 2, y + (h - 15) / 2f, 15);
            if (ui.click(x, y, w, h)) plusHint(ui);
        } else if (s instanceof Setting.Bool b) {
            boolean v = ui.toggle(id, b.on(), right - 30 * TOGGLE, y + (h - 16 * TOGGLE) / 2f, TOGGLE);
            if (v != b.on()) b.set(v);
            else if (ui.click(x, y, w, h)) {
                Hammer.platform().clickSound();
                b.set(!b.on());
            }
        } else if (s instanceof Setting.Slider sl) {
            float ty = narrow ? y + 5 : y + (h - d.lineHeight(8.2f, Font.BOLD)) / 2f, sw = narrow ? w - 2 * pad - 4 : 150;
            d.textRight(sl.text(), right, ty, 8.2f, Theme.accentLight(), Font.BOLD);
            float v = ui.slider(id, sl.value(), sl.min, sl.max, sl.step, narrow ? left + 2 : right - 46 - 150, narrow ? y + 15.5f : y + (h - 14) / 2f, sw);
            if (Math.abs(v - sl.value()) > 0.0001f) sl.set(v);
        } else if (s instanceof Setting.Choice c) {
            float cw = narrow ? w - 2 * pad : 160;
            int v = ui.choice(id, c.labels(), c.get(), right - cw, narrow ? y + 17 : y + 3, cw, narrow ? 17 : h - 6);
            if (v != c.get()) {
                if (c.locked(v)) plusHint(ui, !c.covered(v));
                else c.set(v);
            }
        } else if (s instanceof Setting.Color c) {
            int[] v = ui.color(id, c.get(), c.chroma(), c.chromaAllowed(), right - 30, y + (h - 16) / 2f);
            if (v[0] != c.get()) c.set(v[0]);
            if ((v[1] != 0) != c.chroma()) c.setChroma(v[1] != 0);
        } else if (s instanceof Setting.Text t) {
            float fw = narrow ? w - 2 * pad : Math.min(220, w * 0.5f);
            String v = ui.textField(id, t.get(), Hammer.t("setting." + t.placeholder), "pen", right - fw, narrow ? y + 17 : y + 3, fw, narrow ? 17 : h - 6);
            if (!v.equals(t.get())) t.set(v);
        }
    }

    // ───────────── „Styl szkła” ─────────────

    /** The pane while no module is open: the glass at a glance. */
    private void quickGlass(Ui ui, float x, float y0, float w, float h) {
        Draw d = ui.d;
        d.text(Hammer.t("menu.glass"), x, y0 + 13, 13, Theme.TEXT, Font.BOLD);
        float y = styleCards(ui, x, y0 + 36, w, 3);
        if (Glass.on()) y = glassSliders(ui, x, y + 4, w, 28);
        else {
            for (String line : d.wrap(Hammer.t("glass.classic_hint"), w, 7.8f, Font.MEDIUM, 4)) {
                d.text(line, x, y + 6, 7.8f, Theme.MUTED, Font.MEDIUM);
                y += 10.5f;
            }
            y += 10;
        }
        if (Glass.on()) y = colorChips(ui, x, y, w);
        if (y0 + h - y >= 30 && ui.button("glass.more", Hammer.t("glass.more"), "sliders", x, y0 + h - 30, w, 20, Ui.Style.SECONDARY)) {
            tab = GLASS;
            Hammer.platform().clickSound();
        }
    }

    /** The styles as small panes in their own look, `cols` in a row; returns where the next thing goes. */
    private float styleCards(Ui ui, float x, float y, float w, int cols) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        String now = cfg.glassInUse();
        float gap = 7, cw = (w - gap * (cols - 1)) / cols, ch = cols > 3 ? 40 : 38;
        int shown = cols > 3 ? 4 : 3;
        for (int i = 0; i < shown; i++) {
            String id = Glass.STYLES[i];
            float cx = x + i * (cw + gap);
            boolean on = id.equals(now), hot = ui.hover(cx, y, cw, ch + 14);
            ui.mark("glass.style." + id, cx, y, cw, ch);
            float a = ui.hoverAnim("glass.style." + id, hot);
            int col = cfg.glassColor == 0xFFFFFF ? Theme.accent() : cfg.glassColor | 0xFF000000;
            int top = switch (id) {
                case Glass.DARK -> 0xB8140D1A;
                case Glass.COLOR -> Draw.alpha(Draw.mix(col, 0xFFFFFFFF, 0.18f), 0.86f);
                case Glass.CLASSIC -> 0xFF1F1811;
                default -> 0x94FFFFFF;
            }, low = switch (id) {
                case Glass.DARK -> 0xC40C0812;
                case Glass.COLOR -> Draw.alpha(col, 0.70f);
                case Glass.CLASSIC -> 0xFF17110B;
                default -> 0x5CFFF4EA;
            };
            if (on) d.shadow(cx, y, cw, ch, 6, Draw.alpha(Theme.accent(), 0.36f));
            d.rgradient(cx, y, cw, ch, 9, top, low);
            d.frame(cx, y, cw, ch, 9, on ? 1.6f : 0.8f, on ? Theme.accentLight() : Draw.alpha(0xFFFFFFFF, 0.42f + 0.3f * a));
            d.textCentered(Hammer.t("glass.style." + id), cx + cw / 2f, y + ch + 3.5f, 7.9f, on ? Theme.TEXT : Theme.MUTED, on ? Font.BOLD : Font.MEDIUM);
            if (ui.click(cx, y, cw, ch + 14)) {
                Hammer.platform().clickSound();
                cfg.glass = id;
                cfg.markDirty();
            }
        }
        return y + ch + 20;
    }

    private float glassSliders(Ui ui, float x, float y, float w, float step) {
        Config c = Hammer.config();
        int v;
        if ((v = percent(ui, "blur", c.glassBlur, x, y, w, Glass.saving() ? Hammer.t("glass.saving") : null)) != c.glassBlur) c.glassBlur = v;
        y += step;
        if ((v = percent(ui, "clear", c.glassClear, x, y, w, null)) != c.glassClear) c.glassClear = v;
        y += step;
        if ((v = percent(ui, "round", c.glassRound, x, y, w, null)) != c.glassRound) c.glassRound = v;
        y += step;
        if ((v = percent(ui, "shine", c.glassShine, x, y, w, null)) != c.glassShine) c.glassShine = v;
        y += step;
        if ((v = percent(ui, "shadow", c.glassShadow, x, y, w, null)) != c.glassShadow) c.glassShadow = v;
        return y + step;
    }

    /** One measure of the glass, 0–100 %. `why` – the reason it does nothing right now. */
    private static int percent(Ui ui, String id, int value, float x, float y, float w, String why) {
        Draw d = ui.d;
        d.text(Hammer.t("glass." + id), x, y, 8.2f, why == null ? Theme.TEXT : Theme.DIM, Font.MEDIUM);
        d.textRight(value + "%", x + w, y, 8.2f, Theme.MUTED, Font.MEDIUM);
        if (why != null && ui.hover(x, y, w, 24)) ui.tooltip(why);
        int v = Math.round(ui.slider("glass." + id, value, 0, 100, 1, x + 2, y + 10.5f, w - 4));
        if (v != value) Hammer.config().markDirty();
        return v;
    }

    /** The colours of the glass, and one of the player's own. */
    private float colorChips(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        d.text(Hammer.t("glass.color"), x, y, 8.2f, Theme.TEXT, Font.MEDIUM);
        float size = 18, gap = Math.min(7, (w - 30 - Glass.COLORS.length * size) / Glass.COLORS.length);
        y += 13;
        boolean known = false;
        for (int i = 0; i < Glass.COLORS.length; i++) {
            float cx = x + i * (size + gap);
            boolean on = cfg.glassColor == Glass.COLORS[i], hot = ui.hover(cx, y, size, size);
            known |= on;
            ui.mark("glass.color." + i, cx, y, size, size);
            if (on) d.frame(cx - 2, y - 2, size + 4, size + 4, 8, 1.4f, Theme.accentLight());
            d.rrect(cx, y, size, size, 6, 0xFF000000 | Glass.COLORS[i]);
            if (hot) d.frame(cx, y, size, size, 6, 1, 0xCCFFFFFF);
            if (ui.click(cx, y, size, size)) {
                Hammer.platform().clickSound();
                cfg.glassColor = Glass.COLORS[i];
                cfg.markDirty();
            }
        }
        float ox = x + w - 30;
        if (!known) d.frame(ox - 2, y - 1, 34, 20, 7, 1.4f, Theme.accentLight());
        int[] own = ui.color("glass.own", 0xFF000000 | cfg.glassColor, false, false, ox, y + 1);
        if ((own[0] & 0xFFFFFF) != cfg.glassColor) {
            cfg.glassColor = own[0] & 0xFFFFFF;
            cfg.markDirty();
        }
        if (ui.hover(ox, y + 1, 30, 16)) ui.tooltip(Hammer.t("glass.own"));
        return y + size + 10;
    }

    private void glassPage(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        d.text(Hammer.t("menu.glass"), x + 2, py + 15, 16.5f, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("glass.sub"), x + 2, py + 35.5f, 8, Theme.MUTED, Font.MEDIUM);
        float top = py + 54, height = ph - 54 - GAP;
        ui.beginScroll("glass", x - 4, top, w + 10, height, glassHeight);
        float y = styleCards(ui, x + 2, top + 3, w - 6, 4) + 4;
        if (Glass.on()) {
            y = glassSliders(ui, x + 2, y, w - 6, 29) + 2;
            y = colorChips(ui, x + 2, y, w - 6) + 4;
        }
        float rowH = 30;
        y = section(d, Hammer.t("glass.letters"), x, y);
        row(ui, Hammer.t("settings.hud_font"), x, y, w - 2, rowH - 4);
        int font = "hammer".equals(cfg.hudFont) ? 1 : 0;
        int nf = ui.choice("hudfont", new String[] {Hammer.t("option.font_minecraft"), Hammer.t("option.font_hammer")}, font, x + w - 142, y + 4, 130, rowH - 12);
        if (nf != font) {
            cfg.hudFont = nf == 1 ? "hammer" : "minecraft";
            cfg.markDirty();
        }
        y += rowH;
        accentRow(ui, x, y, w - 2, rowH);
        y += rowH;
        String style = plusChoice(ui, "hudstyle", Hammer.t("settings.hud_style"), Config.HUD_STYLES, "hud_", cfg.hudStyleInUse(), x, y, w - 2, rowH, 130);
        if (style != null) cfg.hudStyle = style;
        y += rowH + 4;
        if (ui.button("glass.reset", Hammer.t("menu.reset"), "reset", x, y, 140, 22, Ui.Style.SECONDARY)) {
            Config fresh = new Config();
            cfg.glass = fresh.glass;
            cfg.glassBlur = fresh.glassBlur;
            cfg.glassClear = fresh.glassClear;
            cfg.glassRound = fresh.glassRound;
            cfg.glassShine = fresh.glassShine;
            cfg.glassShadow = fresh.glassShadow;
            cfg.glassColor = fresh.glassColor;
            cfg.hudFont = fresh.hudFont;
            cfg.markDirty();
            ui.st.closePopup();
        }
        glassHeight = y + 30 - top;
        ui.endScroll();
    }

    /** The accent colour of the client as a row of dots. */
    /** „Wygląd menu gry”: our own screens, or the game's own arrangement in our look – two pictures, one click ({@link MenuStyle}). */
    private float menuStyles(Ui ui, float x, float y, float w) {
        Draw d = ui.d;
        String now = MenuStyle.current(Hammer.config());
        float gap = 8, cw = (w - gap) / 2f, ph = Math.min(92, cw * 0.5f), h = ph + 34;
        for (int i = 0; i < 2; i++) {
            String style = i == 0 ? MenuStyle.HAMMER : MenuStyle.CLASSIC;
            float cx = x + i * (cw + gap);
            boolean on = style.equals(now), hot = ui.hover(cx, y, cw, h);
            float a = ui.hoverAnim("menus." + style, hot || on);
            if (Glass.on()) Glass.tile(d, cx, y, cw, h, 8, a, on ? 0.6f : 0, 1);
            else d.panel(cx, y, cw, h, 8, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Theme.LINE, Theme.accent(), a));
            menuPicture(d, i == 0, cx + 6, y + 6, cw - 12, ph - 6);
            d.text(Hammer.t("settings.menus." + style), cx + 9, y + ph + 5, 9, on ? Theme.accentLight() : Theme.TEXT, Font.BOLD);
            d.text(d.ellipsis(Hammer.t("settings.menus." + style + ".sub"), cw - 18, 7, Font.MEDIUM), cx + 9, y + ph + 17.5f, 7, Theme.MUTED, Font.MEDIUM);
            if (on) {
                d.frame(cx, y, cw, h, 8, 1.2f, Theme.accent());
                d.circle(cx + cw - 13, y + 13, 6.5f, Theme.accent());
                d.check(cx + cw - 16.2f, y + 9.8f, 6.4f, Theme.INK);
            }
            if (ui.click(cx, y, cw, h) && !on) {
                Hammer.platform().clickSound();
                MenuStyle.pick(style);
            }
        }
        if (MenuStyle.OWN.equals(now)) d.text(Hammer.t("settings.menus.own"), x + 2, y + h + 4, 7.5f, Theme.DIM, Font.MEDIUM);
        return y + h + (MenuStyle.OWN.equals(now) ? 16 : 2);
    }

    /** The list of servers in small, as either look has it. */
    private static void menuPicture(Draw d, boolean own, float x, float y, float w, float h) {
        d.rgradient(x, y, w, h, 5, 0xFF2A1A10, 0xFF120B08);
        d.glow(x + w * 0.72f, y + h * 0.9f, h * 0.7f, Draw.alpha(Theme.accent(), 0.22f));
        int ink = 0xFFE9DDD0;
        if (own) {
            float list = w * 0.55f, row = (h - 22) / 3f;
            for (int i = 0; i < 3; i++) {
                float ry = y + 5 + i * (row + 2);
                d.rrect(x + 5, ry, list, row, 3, 0x38FFFFFF);
                d.rrect(x + 8, ry + 2.5f, row - 5, row - 5, 2, i == 0 ? Theme.accent() : i == 1 ? 0xFF5FD98C : 0xFF4FB4FF);
                d.rrect(x + 8 + row, ry + row * 0.3f, list * 0.4f, 1.8f, 0.9f, ink);
                d.rrect(x + 8 + row, ry + row * 0.62f, list * 0.28f, 1.4f, 0.7f, Draw.alpha(ink, 0.45f));
            }
            d.rrect(x + list + 10, y + 5, w - list - 15, h - 20, 4, 0x2EFFFFFF);
            d.circle(x + list + 10 + (w - list - 15) / 2f, y + h * 0.34f, 5, Draw.alpha(Theme.accent(), 0.9f));
            d.rrect(x + list + 10 + (w - list - 15) * 0.2f, y + h * 0.52f, (w - list - 15) * 0.6f, 1.8f, 0.9f, ink);
            d.rrect(x + 5, y + h - 11, w * 0.24f, 7, 3, Theme.accent());
            d.rrect(x + 8 + w * 0.24f, y + h - 11, w * 0.24f, 7, 3, 0x40FFFFFF);
        } else {
            float list = w * 0.6f, lx = x + (w - list) / 2f, pane = h - 24;
            d.fill(x, y + 4, w, pane, 0x70000000);
            d.fill(x, y + 4, w, 0.75f, Draw.alpha(Theme.accentLight(), 0.8f));
            d.fill(x, y + 4 + pane, w, 0.75f, Draw.alpha(Theme.accentLight(), 0.8f));
            float row = (pane - 4) / 3f;
            for (int i = 0; i < 3; i++) {
                float ry = y + 6 + i * row;
                d.rrect(lx, ry, row - 2, row - 2, 1, i == 0 ? Theme.accent() : i == 1 ? 0xFF5FD98C : 0xFF4FB4FF);
                d.rrect(lx + row + 1, ry + row * 0.18f, list * 0.42f, 1.8f, 0.9f, ink);
                d.rrect(lx + row + 1, ry + row * 0.52f, list * 0.3f, 1.4f, 0.7f, Draw.alpha(ink, 0.45f));
            }
            d.rrect(lx + list + 3, y + 7, 2, pane * 0.5f, 1, Theme.accentLight());
            for (int r = 0; r < 2; r++) for (int i = 0; i < 3; i++) d.rrect(lx + i * (list / 3f), y + h - 17 + r * 8, list / 3f - 2, 6, 2.5f, 0x4AFFFFFF);
        }
    }

    private void accentRow(Ui ui, float x, float y, float w, float rowH) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        row(ui, Hammer.t("settings.accent"), x, y, w, rowH - 4);
        float each = Math.min(22, (w - 120) / Theme.ACCENT_IDS.length), sx = x + w - 10 - Theme.ACCENT_IDS.length * each;
        for (int i = 0; i < Theme.ACCENT_IDS.length; i++) {
            String id = Theme.ACCENT_IDS[i];
            float cx = sx + (i + 0.5f) * each, cy = y + (rowH - 4) / 2f, r = each * 0.32f;
            boolean sel = id.equals(cfg.accent);
            boolean hot = ui.hover(cx - each / 2, cy - 10, each, 20);
            float a = ui.hoverAnim("accent." + id, hot || sel);
            if (sel) d.rrect(cx - r - 2.6f, cy - r - 2.6f, 2 * r + 5.2f, 2 * r + 5.2f, r + 2.6f, 0xFFFFFFFF);
            float q = r + 0.8f * a;
            d.rrect(cx - q, cy - q, 2 * q, 2 * q, q, Theme.accentOf(id));
            if (ui.click(cx - each / 2, cy - 10, each, 20)) {
                Hammer.platform().clickSound();
                cfg.accent = id;
                cfg.markDirty();
            }
        }
    }

    /** Niebo's palette as colour chips (dark, main and light of each): a click picks it, the name shows on hover. */
    private void paletteRow(Ui ui, SkyModule sky, float x, float y, float w, float h) {
        Draw d = ui.d;
        Setting.Choice c = sky.paletteChoice();
        boolean hot = ui.hover(x, y, w, h);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.11f : Glass.on() ? 0.055f : 0.03f));
        d.textIn(c.label(), x + 12, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
        int n = c.options.length, picked = c.get();
        float chip = 17, gap = 5;
        float cx = x + w - 12 - n * chip - (n - 1) * gap, cy = y + (h - chip) / 2f;
        Skies.Look look = sky.look();
        for (int i = 0; i < n; i++) {
            float px = cx + i * (chip + gap);
            boolean on = i == picked, over = ui.hover(px - 2, cy - 2, chip + 4, chip + 4);
            if (i == 0) {
                // the sky's own colours: a little picture of the sky picked now
                d.rrect(px, cy, chip, chip, 5, Draw.alpha(0xFFFFFFFF, 0.08f));
                d.icon("sky", px + 3.5f, cy + 3.5f, 10, on ? Theme.accentLight() : Theme.TEXT);
            } else {
                int dark = Skies.paletteColor(i, 0, look.customDark, look.customLight);
                int main = Skies.paletteColor(i, 1, look.customDark, look.customLight);
                int light = Skies.paletteColor(i, 2, look.customDark, look.customLight);
                d.rgradient(px, cy, chip, chip * 0.6f, 5, 0xFF000000 | light, 0xFF000000 | main);
                d.rgradient(px, cy + chip * 0.45f, chip, chip * 0.55f, 5, 0xFF000000 | main, 0xFF000000 | dark);
            }
            if (on) {
                d.frame(px - 2, cy - 2, chip + 4, chip + 4, 7, 1.5f, Theme.accent());
                d.glow(px + chip / 2f, cy + chip / 2f, chip, Draw.alpha(Theme.accent(), 0.16f));
            } else if (over) d.frame(px - 1, cy - 1, chip + 2, chip + 2, 6, 1, Draw.alpha(0xFFFFFFFF, 0.5f));
            if (over) ui.tooltip(Hammer.t("option." + c.options[i]));
            if (ui.click(px - 2, cy - 2, chip + 4, chip + 4) && i != picked) {
                c.set(i);
                Hammer.platform().clickSound();
            }
        }
    }

    // ───────────── Niebo: the skies as pictures ─────────────

    /** The skies' atlas (textures/skies.png): {@link #SKY_COLS} tiles of 192 × 108 per row, in {@link Skies#IDS} order. */
    private static final int SKY_TILE_W = 192, SKY_TILE_H = 108, SKY_COLS = 6;
    private static final float SKY_GAP = 6, SKY_LABEL = 15;

    private static int skyColumns(float w) {
        return w >= 420 ? 4 : 3;
    }

    private static float skyGridHeight(float w) {
        int cols = skyColumns(w);
        float tileW = (w - SKY_GAP * (cols - 1)) / cols;
        int rows = (Skies.IDS.length + cols - 1) / cols;
        return rows * (tileW * 9f / 16f + SKY_LABEL) + (rows - 1) * SKY_GAP;
    }

    /** Every sky as a small picture: a click picks it (and switches Niebo on). All of them are free. */
    private void skyGrid(Ui ui, SkyModule sky, float x, float y, float w) {
        Draw d = ui.d;
        Setting.Choice choice = sky.choice();
        int cols = skyColumns(w);
        float tileW = (w - SKY_GAP * (cols - 1)) / cols;
        float imgH = tileW * 9f / 16f;
        int texW = SKY_TILE_W * SKY_COLS, texH = SKY_TILE_H * ((Skies.IDS.length + SKY_COLS - 1) / SKY_COLS);
        int picked = choice.get();
        for (int i = 0; i < Skies.IDS.length; i++) {
            float tx = x + (i % cols) * (tileW + SKY_GAP);
            float ty = y + (i / cols) * (imgH + SKY_LABEL + SKY_GAP);
            boolean hot = ui.hover(tx, ty, tileW, imgH + SKY_LABEL);
            boolean on = i == picked;
            d.rrect(tx, ty, tileW, imgH + SKY_LABEL, 8, Draw.alpha(on ? Theme.accent() : 0xFFFFFFFF, on ? 0.16f : hot ? 0.07f : 0.03f));
            d.region("skies", texW, texH, (i % SKY_COLS) * SKY_TILE_W, (i / SKY_COLS) * SKY_TILE_H, SKY_TILE_W, SKY_TILE_H,
                    tx + 2, ty + 2, tileW - 4, imgH - 2, 0xFFFFFFFF);
            if (hot) d.fill(tx + 2, ty + 2, tileW - 4, imgH - 2, 0x14FFFFFF);
            if (on) {
                d.frame(tx, ty, tileW, imgH + SKY_LABEL, 8, 1.5f, Theme.accent());
                d.glow(tx + tileW / 2f, ty + imgH / 2f, tileW * 0.55f, Draw.alpha(Theme.accent(), 0.12f));
            }
            String name = Hammer.t("option." + Skies.IDS[i]);
            d.textCentered(d.ellipsis(name, tileW - 8, 7.5f, Font.MEDIUM), tx + tileW / 2f, ty + imgH + 3, 7.5f,
                    on ? Theme.accentLight() : Theme.TEXT, Font.MEDIUM);
            if (ui.click(tx, ty, tileW, imgH + SKY_LABEL)) {
                choice.set(i);
                if (!sky.enabled()) sky.setEnabled(true);
                Hammer.platform().clickSound();
            }
        }
    }

    // ───────────── the client's own settings ─────────────

    private void clientSettings(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        Platform p = Hammer.platform();
        d.text(Hammer.t("menu.settings"), x + 2, py + 15, 16.5f, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("menu.settings.sub"), x + 2, py + 35.5f, 8, Theme.MUTED, Font.MEDIUM);
        float top = py + 54;
        float height = ph - 54 - GAP;
        float rowH = 32;
        ui.beginScroll("client", x - 4, top, w + 8, height, clientHeight);
        float y = top + 2;

        if (MenuStyle.offered()) {
            y = section(d, Hammer.t("settings.menus"), x, y);
            y = menuStyles(ui, x, y, w) + 6;
        }
        if (pl.hammershop.client.core.WindowFrame.offered()) {
            y = section(d, Hammer.t("settings.window"), x, y);
            row(ui, Hammer.t("settings.borderless"), x, y, w, rowH - 4);
            pl.hammershop.client.core.WindowFrame.Mode[] modes = pl.hammershop.client.core.WindowFrame.Mode.values();
            int mode = pl.hammershop.client.core.WindowFrame.mode().ordinal(), cw = 130;
            int next = ui.choice("cs.borderless", pl.hammershop.client.core.WindowFrame.labels(), mode, x + w - 8 - cw, y + (rowH - 4 - 20) / 2f, cw, 20);
            if (next != mode) pl.hammershop.client.core.WindowFrame.pick(modes[next]);
            y += rowH;
            for (String line : d.wrap(Hammer.t("settings.borderless.sub"), w - 8, 8, Font.MEDIUM, 4)) {
                d.text(line, x + 4, y, 8, Theme.MUTED, Font.MEDIUM);
                y += 11;
            }
            y += 8;
        }
        y = section(d, Hammer.t("settings.look"), x, y);
        accentRow(ui, x, y, w, rowH);
        y += rowH;
        y = toggleRow(ui, "anim", Hammer.t("settings.animations"), cfg.animations, x, y, w, rowH, v -> cfg.animations = v);
        y = toggleRow(ui, "menu", Hammer.t("settings.custom_menu"), cfg.customMenu, x, y, w, rowH, v -> cfg.customMenu = v);
        y = toggleRow(ui, "pause", Hammer.t("settings.pause_buttons"), cfg.pauseButtons, x, y, w, rowH, v -> cfg.pauseButtons = v);
        // our own screens in place of the game's (only where this game version can)
        if (Hammer.platform().supports(Platform.Feature.PAUSE_SCREEN)) {
            y = toggleRow(ui, "pausescreen", Hammer.t("settings.pause_screen"), cfg.pauseScreen, x, y, w, rowH, v -> MenuStyle.one(() -> cfg.pauseScreen = v));
        }
        if (Hammer.platform().supports(Platform.Feature.LOADING_SCREENS)) {
            y = toggleRow(ui, "loadingscreens", Hammer.t("settings.loading_screens"), cfg.loadingScreens, x, y, w, rowH, v -> cfg.loadingScreens = v);
        }
        if (Hammer.platform().supports(Platform.Feature.GAME_SCREENS)) {
            y = toggleRow(ui, "gamescreens", Hammer.t("settings.game_screens"), cfg.gameScreens, x, y, w, rowH, v -> cfg.gameScreens = v);
        }
        if (Hammer.platform().supports(Platform.Feature.WORLDS_SCREEN)) {
            y = toggleRow(ui, "worldsscreen", Hammer.t("settings.worlds_screen"), cfg.worldsScreen, x, y, w, rowH, v -> MenuStyle.one(() -> cfg.worldsScreen = v));
        }
        if (Hammer.platform().supports(Platform.Feature.REALMS_SCREEN)) {
            y = toggleRow(ui, "realmsscreen", Hammer.t("settings.realms_screen"), cfg.realmsScreen, x, y, w, rowH, v -> MenuStyle.one(() -> cfg.realmsScreen = v));
        }
        if (Hammer.platform().supports(Platform.Feature.SERVERS_SCREEN)) {
            y = toggleRow(ui, "serversscreen", Hammer.t("settings.servers_screen"), cfg.serversScreen, x, y, w, rowH, v -> MenuStyle.one(() -> cfg.serversScreen = v));
        }
        if (Hammer.platform().supports(Platform.Feature.OPTIONS_SCREEN)) {
            y = toggleRow(ui, "optionsscreen", Hammer.t("settings.options_screen"), cfg.settingsScreen, x, y, w, rowH, v -> MenuStyle.one(() -> cfg.settingsScreen = v));
        }
        String bg = plusChoice(ui, "menubg", Hammer.t("settings.menu_background"), Config.MENU_BACKGROUNDS, "bg_", cfg.menuBackgroundInUse(), x, y, w, rowH, 160);
        if (bg != null) cfg.menuBackground = bg;
        if ("custom".equals(cfg.menuBackgroundInUse()) && Backdrop.custom() == null) {
            d.textRight(Hammer.t("plus.custom_missing"), x + w - 180, y + (rowH - 4 - d.lineHeight(7.5f, Font.MEDIUM)) / 2f, 7.5f, Theme.WARN, Font.MEDIUM);
        }
        y += rowH;

        y = section(d, "HUD", x, y + 6);
        y = toggleRow(ui, "hud", Hammer.t("settings.hud_visible"), cfg.hudVisible, x, y, w, rowH, v -> cfg.hudVisible = v);
        row(ui, Hammer.t("settings.hud_scale"), x, y, w, rowH - 4);
        d.textRight(Math.round(cfg.hudScaleInUse() * 100) + "%", x + w - 12, y + (rowH - 4 - d.lineHeight(8.5f, Font.BOLD)) / 2f, 8.5f, Theme.accentLight(), Font.BOLD);
        cfg.setHudScale(ui.slider("cs.hudscale", cfg.hudScaleInUse(), Config.HUD_SCALE_MIN, Config.HUD_SCALE_MAX, 0.05f, x + w - 12 - 46 - 150, y + (rowH - 4 - 14) / 2f, 150));
        y += rowH;
        row(ui, Hammer.t("settings.hud_font"), x, y, w, rowH - 4);
        int font = "hammer".equals(cfg.hudFont) ? 1 : 0;
        int nf = ui.choice("hudfont", new String[] {Hammer.t("option.font_minecraft"), Hammer.t("option.font_hammer")}, font, x + w - 172, y + 3, 160, rowH - 10);
        if (nf != font) {
            cfg.hudFont = nf == 1 ? "hammer" : "minecraft";
            cfg.markDirty();
        }
        y += rowH;
        String style = plusChoice(ui, "hudstyle", Hammer.t("settings.hud_style"), Config.HUD_STYLES, "hud_", cfg.hudStyleInUse(), x, y, w, rowH, 160);
        if (style != null) cfg.hudStyle = style;
        y += rowH;

        // Hammer+
        y = section(d, "Hammer+", x, y + 6);
        boolean plus = Hammer.plus();
        row(ui, plus ? plusUntil(cfg) : Hammer.t("plus.inactive"), x, y, w, rowH - 4);
        if (plus) PlusBadge.draw(d, x + w - 12 - PlusBadge.width(d, 14), y + (rowH - 4 - 14) / 2f, 14, 1f);
        else if (!cfg.plusShopUrl().isEmpty() && ui.button("plus.shop", Hammer.t("plus.get"), "crown", x + w - 12 - 118, y + 3, 118, rowH - 10, Ui.Style.SECONDARY)) p.openUrl(cfg.plusShopUrl());
        y += rowH;
        if (p.supports(Platform.Feature.CAPES)) {
            // Hammer and Żar for everybody, the rest with Hammer+ when its set has it, or owned (the launcher's shop, a code)
            String worn = pl.hammershop.client.core.Capes.own(cfg);
            // a design and an item cape are named by where they come from, not by their code or key
            String kind = worn == null ? null : worn.startsWith(pl.hammershop.client.core.ItemCapes.PREFIX) ? "item"
                    : worn.startsWith(pl.hammershop.client.core.CapeDesign.PREFIX) ? "design" : worn;
            String cape = kind != null ? Hammer.t("cape." + kind) : Hammer.t("plus.cape_none");
            row(ui, Hammer.t("plus.cape", cape), x, y, w, rowH - 4);
            d.textRight(Hammer.t("plus.in_launcher"), x + w - 12, y + (rowH - 4 - d.lineHeight(7.5f, Font.MEDIUM)) / 2f, 7.5f, Theme.DIM, Font.MEDIUM);
            y += rowH;
            // Dodatki: wings, halo, hat, pet and trail – picked in the launcher, next to the capes (Hammer+ set or owned)
            pl.hammershop.client.core.Cosmetics.Look look = pl.hammershop.client.core.Cosmetics.own(cfg);
            java.util.List<String> extras = new java.util.ArrayList<>();
            String[][] on = {{"wings", look.wings()}, {"halo", look.halo()}, {"hat", look.hat()}, {"pet", look.pet()}, {"trail", look.trail()}};
            for (String[] thing : on) if (thing[1] != null) extras.add(pl.hammershop.client.core.Cosmetics.called(thing[0], thing[1]));
            row(ui, Hammer.t("plus.cosmetics", extras.isEmpty() ? Hammer.t("plus.cape_none") : String.join(", ", extras)), x, y, w, rowH - 4);
            d.textRight(Hammer.t("plus.in_launcher"), x + w - 12, y + (rowH - 4 - d.lineHeight(7.5f, Font.MEDIUM)) / 2f, 7.5f, Theme.DIM, Font.MEDIUM);
            y += rowH;
            y = toggleRow(ui, "capes", Hammer.t("settings.other_capes"), cfg.otherCapes, x, y, w, rowH, v -> cfg.otherCapes = v);
            y = toggleRow(ui, "cosmetics", Hammer.t("settings.other_cosmetics"), cfg.otherCosmetics, x, y, w, rowH, v -> cfg.otherCosmetics = v);
            y = toggleRow(ui, "itemskins", Hammer.t("settings.other_item_skins"), cfg.otherItemSkins, x, y, w, rowH, v -> cfg.otherItemSkins = v);
        }

        y = section(d, Hammer.t("settings.profiles"), x, y + 6);
        row(ui, Hammer.t("settings.profile_current", cfg.active().name), x, y, w, rowH - 4);
        if (ui.button("p.new", Hammer.t("settings.profile_new"), "plus", x + w - 12 - 208, y + 3, 100, rowH - 10, Ui.Style.SECONDARY)) {
            String key = cfg.addProfile(Hammer.t("settings.profile_name", cfg.profiles.size() + 1), true);
            switchProfile(key);
        }
        if (ui.button("p.del", Hammer.t("settings.profile_delete"), "trash", x + w - 12 - 100, y + 3, 100, rowH - 10, Ui.Style.DANGER, cfg.profiles.size() > 1)) {
            String old = cfg.profile;
            for (Module m : Modules.ALL) if (m.enabled()) m.onDisable();
            cfg.removeProfile(old);
            Modules.apply(true);
        }
        y += rowH;
        // the profile turns on by itself on a server
        String server = Config.serverKey(p.game().inWorld() ? p.game().worldKey() : "");
        if (!server.isEmpty()) {
            String here = server;
            y = toggleRow(ui, "p.server", Hammer.t("settings.profile_server", ellipsisHost(here)), cfg.active().servers.contains(here), x, y, w, rowH,
                v -> cfg.bindServer(cfg.profile, here, v));
        }
        if (!cfg.active().servers.isEmpty()) {
            row(ui, Hammer.t("settings.profile_servers", serverList(cfg.active().servers)), x, y, w, rowH - 4);
            if (ui.button("p.clear", Hammer.t("settings.profile_servers_clear"), "eraser", x + w - 12 - 100, y + 3, 100, rowH - 10, Ui.Style.SECONDARY)) {
                cfg.active().servers.clear();
                cfg.markDirty();
            }
            y += rowH;
        } else if (server.isEmpty()) {
            row(ui, Hammer.t("settings.profile_server_hint"), x, y, w, rowH - 4);
            y += rowH;
        }

        y = section(d, Hammer.t("settings.keys"), x, y + 6);
        java.util.Map<String, Platform.KeyBind> binds = new java.util.HashMap<>();
        for (Platform.KeyBind b : p.keyBinds()) binds.put(b.id(), b);
        for (Keys k : Keys.values()) {
            if (k == Keys.FREELOOK && Modules.freelook == null) continue;
            if (k == Keys.ZOOM && Modules.zoom == null) continue;
            if (k == Keys.WAYPOINTS && Modules.waypoints == null) continue;
            row(ui, Hammer.t("key." + k.id), x, y, w, rowH - 4);
            Platform.KeyBind b = binds.get(k.binding());
            if (b != null) KeysScreen.chip(ui, b, x + w - 12, y + 3, rowH - 10);
            else {
                String name = p.keyName(k.id);
                float kw = Math.max(34, d.textWidth(name, 8, Font.BOLD) + 16);
                d.panel(x + w - 12 - kw, y + 5, kw, rowH - 14, 6, Theme.CARD_HOVER, Theme.LINE_STRONG);
                d.textCentered(name, x + w - 12 - kw / 2f, y + 5 + (rowH - 14 - d.lineHeight(8, Font.BOLD)) / 2f, 8, Theme.TEXT, Font.BOLD);
            }
            y += rowH;
        }
        if (binds.isEmpty()) {
            if (ui.button("controls", Hammer.t("settings.change_keys"), "keystrokes", x, y + 2, 200, 26, Ui.Style.SECONDARY)) p.showVanilla(Platform.Vanilla.CONTROLS, this);
        } else if (ui.button("allkeys", Hammer.t("settings.change_keys"), "keystrokes", x, y + 2, 200, 26, Ui.Style.SECONDARY)) {
            KeysScreen s = new KeysScreen();
            s.parent = this;
            Hammer.open(s);
        }
        if (!cfg.discordUrl.isEmpty() && ui.button("s.discord", Hammer.t("pause.discord"), "discord", x + w - 150, y + 2, 150, 26, Ui.Style.DISCORD)) p.openUrl(cfg.discordUrl);
        clientHeight = y + 36 - top;
        ui.endScroll();
    }

    /** "Aktywny do 12.12.2026" / "Aktywny bezterminowo". */
    private static String plusUntil(Config cfg) {
        if (cfg.plusUntil <= 0) return Hammer.t("plus.active_forever");
        java.time.LocalDate day = java.time.Instant.ofEpochSecond(cfg.plusUntil).atZone(java.time.ZoneId.systemDefault()).toLocalDate();
        return Hammer.t("plus.active_until", day.format(java.time.format.DateTimeFormatter.ofPattern("dd.MM.yyyy")));
    }

    /**
     * A dropdown whose first option is free and the others need Hammer+. Returns the newly chosen id, or null when
     * nothing changed (a locked choice only shows the Hammer+ note).
     */
    private String plusChoice(Ui ui, String id, String label, String[] ids, String langPrefix, String current, float x, float y, float w, float rowH, float width) {
        row(ui, label, x, y, w, rowH - 4);
        String[] labels = new String[ids.length];
        int cur = 0;
        for (int i = 0; i < ids.length; i++) {
            labels[i] = Hammer.t("option." + langPrefix + ids[i]) + (i > 0 ? "  +" : "");
            if (ids[i].equals(current)) cur = i;
        }
        int chosen = ui.choice("cs." + id, labels, cur, x + w - 12 - width, y + 3, width, rowH - 10);
        if (chosen == cur) return null;
        if (chosen > 0 && !Hammer.plus()) {
            plusHint(ui);
            return null;
        }
        Hammer.config().markDirty();
        return ids[chosen];
    }

    private static float section(Draw d, String title, float x, float y) {
        d.text(title.toUpperCase(Locale.ROOT), x + 2, y + 4, 7.5f, Theme.accentLight(), Font.BOLD);
        return y + 20;
    }

    private static void row(Ui ui, String label, float x, float y, float w, float h) {
        boolean hot = ui.hover(x, y, w, h);
        ui.d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.11f : Glass.on() ? 0.055f : 0.03f));
        ui.d.textIn(label, x + 12, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
    }

    private interface BoolSetter {
        void set(boolean v);
    }

    private static float toggleRow(Ui ui, String id, String label, boolean value, float x, float y, float w, float rowH, BoolSetter setter) {
        row(ui, label, x, y, w, rowH - 4);
        boolean v = ui.toggle("cs." + id, value, x + w - 12 - 30 * TOGGLE, y + (rowH - 4 - 16 * TOGGLE) / 2f, TOGGLE);
        if (v != value) {
            setter.set(v);
            Hammer.config().markDirty();
        }
        return y + rowH;
    }
}
