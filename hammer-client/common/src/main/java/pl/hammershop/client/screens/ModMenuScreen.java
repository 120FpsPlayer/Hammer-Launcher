package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Skies;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.module.feature.SkyModule;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The module panel (right Shift): categories on the left, a searchable grid of module cards with switches, a
 * settings page per module, and the client's own settings (accent colour, profiles, menus, keys).
 */
public class ModMenuScreen extends UiScreen {
    private static final String[] TABS = {"all", "hud", "gameplay", "visual", "world", "performance", "settings"};
    private static final String[] TAB_ICONS = {"grid", "hud", "gamepad", "palette", "world", "rocket", "gear"};

    private String tab = "all";
    private String search = "";
    private Module editing;
    /** When the "this needs Hammer+" note was last asked for (screen time). */
    private float plusHintAt = -10f;
    /** The last locked thing clicked is bought in the launcher's shop (Hammer+ does not give it) – the hint says so. */
    private boolean plusHintShop;
    private float clientHeight = 620;

    public ModMenuScreen() {
    }

    /** Opens straight on one module's settings (right click in the HUD editor). */
    /** The panel opened on its own settings (accent, profiles, menus, keys). */
    public static ModMenuScreen settings() {
        ModMenuScreen s = new ModMenuScreen();
        s.tab = "settings";
        return s;
    }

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

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        boolean inWorld = Hammer.game().inWorld();
        float in = ui.enter(0f, 0.3f);
        if (inWorld) {
            Backdrop.dim(ui, 0.62f * in);
            if (Christmas.on()) Christmas.snow(ui, in);
        } else Backdrop.menu(ui, false);

        float pw = Math.min(790, ui.w - 32);
        float ph = Math.min(460, ui.h - 28);
        float px = (ui.w - pw) / 2f;
        float py = (ui.h - ph) / 2f + (1 - in) * 14;
        float side = 170;

        d.shadow(px, py, pw, ph, 22, 0x99000000);
        Aura.panel(ui, px, py, pw, ph, 14, in);
        d.panel(px, py, pw, ph, 14, Theme.PANEL, Theme.LINE_STRONG);
        // sidebar plate
        d.rrect(px + 1, py + 1, side, ph - 2, 13, 0xFF120D08);
        d.fill(px + side - 12, py + 1, 13, ph - 2, 0xFF120D08);
        d.fill(px + side, py + 1, 1, ph - 2, Theme.LINE);

        sidebar(ui, px, py, side, ph);

        float cx = px + side + 16;
        float cw = pw - side - 32;
        if ("settings".equals(tab)) clientSettings(ui, cx, py, cw, ph);
        else if (editing != null) moduleSettings(ui, cx, py, cw, ph);
        else grid(ui, cx, py, cw, ph);

        Aura.edge(ui, px, py, pw, ph, 14, in);
        // the way out without Esc
        if (ui.iconButton("close", "close", px + pw - 40, py + 15, 24, Hammer.t("menu.close"))) {
            Hammer.back(this);
            return;
        }

        // "this needs Hammer+" – shown for a moment after a locked option was clicked
        float age = ui.time - plusHintAt;
        if (age < 3.4f) {
            float a = Math.min(1f, age / 0.18f) * Math.min(1f, (3.4f - age) / 0.4f);
            String text = Hammer.t(plusHintShop ? "plus.shop" : "plus.locked");
            float tw = d.textWidth(text, 8.5f, Font.BOLD) + 44;
            float tx = px + side + (pw - side - tw) / 2f;
            float ty = py + ph - 46 - (1 - a) * 6;
            d.shadow(tx, ty, tw, 26, 10, Draw.alpha(0xFF000000, 0.5f * a));
            d.panel(tx, ty, tw, 26, 13, Draw.alpha(0xFF241A08, 0.97f * a), Draw.alpha(PlusBadge.GOLD, 0.75f * a));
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

    // ───────────── sidebar ─────────────

    private void sidebar(Ui ui, float px, float py, float side, float ph) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        Aura.halo(ui, px + 28, py + 28, 30, 1f, false);
        d.logo(px + 14, py + 14, 28, 0xFFFFFFFF);
        d.text("Hammer Client", px + 48, py + 15, 10.5f, Theme.TEXT, Font.BOLD);
        float vx = px + 48;
        if (Hammer.plus()) vx += PlusBadge.draw(d, vx, py + 28.5f, 10, 1f) + 5;
        d.text(d.ellipsis("v" + Hammer.version() + "  ·  MC " + Hammer.platform().minecraftVersion(), px + side - 8 - vx, 7f, Font.MEDIUM), vx, py + 29, 7f, Theme.DIM, Font.MEDIUM);

        float y = py + 58;
        for (int i = 0; i < TABS.length; i++) {
            if (i == TABS.length - 1) {
                d.fill(px + 14, y + 4, side - 28, 1, Theme.LINE);
                y += 10;
            }
            String id = TABS[i];
            // a tab with no modules on this game version (Świat on 1.8.9) is left out
            if (!"all".equals(id) && !"settings".equals(id) && count(id) == 0) continue;
            boolean sel = id.equals(tab);
            boolean hot = ui.hover(px + 8, y, side - 16, 26);
            float a = ui.hoverAnim("tab." + id, hot || sel);
            if (sel) {
                d.glow(px + 10, y + 13, 22, Draw.alpha(Theme.accent(), 0.30f));
                d.rrect(px + 8, y, side - 16, 26, 8, Draw.alpha(Theme.accent(), 0.16f));
                d.rrect(px + 8, y + 6, 2.5f, 14, 1.2f, Theme.accent());
            } else d.rrect(px + 8, y, side - 16, 26, 8, Draw.alpha(0xFFFFFFFF, 0.05f * a));
            d.icon(TAB_ICONS[i], px + 20, y + 7.5f, 11, sel ? Theme.accent() : Draw.mix(Theme.MUTED, Theme.TEXT, a));
            d.textIn(tabLabel(id), px + 40, y, 26, 9, sel ? Theme.TEXT : Draw.mix(Theme.MUTED, Theme.TEXT, a), sel ? Font.BOLD : Font.MEDIUM);
            if (!"settings".equals(id)) {
                // how many of the tab's modules are on, out of how many: "12/41"
                String n = "/" + count(id);
                d.textRight(n, px + side - 18, y + 8.5f, 7.5f, Theme.DIM, Font.BOLD);
                d.textRight(String.valueOf(enabledCount(id)), px + side - 18 - d.textWidth(n, 7.5f, Font.BOLD), y + 8.5f, 7.5f, sel ? Theme.accentLight() : Draw.mix(Theme.DIM, Theme.accentLight(), 0.55f), Font.BOLD);
            }
            if (ui.click(px + 8, y, side - 16, 26)) {
                Hammer.platform().clickSound();
                tab = id;
                editing = null;
            }
            y += 29;
        }

        // bottom: profile + HUD editor
        float by = py + ph - 96;
        d.text(Hammer.t("menu.profile"), px + 14, by, 7.5f, Theme.DIM, Font.BOLD);
        List<String> keys = new ArrayList<>(cfg.profiles.keySet());
        String[] names = new String[keys.size()];
        for (int i = 0; i < names.length; i++) names[i] = cfg.profiles.get(keys.get(i)).name;
        int cur = Math.max(0, keys.indexOf(cfg.profile));
        int chosen = ui.choice("profile", names, cur, px + 12, by + 13, side - 24, 24);
        if (chosen != cur) switchProfile(keys.get(chosen));
        if (ui.button("edit_hud", Hammer.t("menu.edit_hud"), "move", px + 12, py + ph - 44, side - 24, 30, Ui.Style.HERO)) {
            HudEditorScreen s = new HudEditorScreen();
            s.parent = this;
            Hammer.open(s);
        }
    }

    private static void switchProfile(String key) {
        Hammer.switchProfile(key);
    }

    /** The first servers of a list and how many more ("a, b, c +2"). */
    private static String serverList(List<String> servers) {
        int shown = Math.min(3, servers.size());
        String s = String.join(", ", servers.subList(0, shown));
        return servers.size() > shown ? s + " +" + (servers.size() - shown) : s;
    }

    /** A long server address shortened for a settings row. */
    private static String ellipsisHost(String host) {
        return host.length() > 32 ? host.substring(0, 31) + "…" : host;
    }

    private static String tabLabel(String id) {
        return switch (id) {
            case "all" -> Hammer.t("menu.all");
            case "settings" -> Hammer.t("menu.settings");
            default -> Hammer.t("category." + id);
        };
    }

    private static int enabledCount(String tab) {
        int n = 0;
        for (Module m : Modules.ALL) if ((tab.equals("all") || m.category.id.equals(tab)) && m.enabled()) n++;
        return n;
    }

    private static int count(String tab) {
        int n = 0;
        for (Module m : Modules.ALL) if (tab.equals("all") || m.category.id.equals(tab)) n++;
        return n;
    }

    // ───────────── module grid ─────────────

    private List<Module> visible() {
        String q = search.trim().toLowerCase(Locale.ROOT);
        List<Module> list = new ArrayList<>();
        for (Module m : Modules.ALL) {
            if (!tab.equals("all") && !m.category.id.equals(tab)) continue;
            if (!q.isEmpty() && !m.name().toLowerCase(Locale.ROOT).contains(q) && !m.description().toLowerCase(Locale.ROOT).contains(q)) continue;
            list.add(m);
        }
        return list;
    }

    private void grid(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        List<Module> list = visible();
        int on = 0;
        for (Module m : list) if (m.enabled()) on++;
        d.text(tabLabel(tab), x, py + 16, 15, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("menu.enabled_count", on, list.size()), x, py + 35, 8, Theme.DIM, Font.MEDIUM);
        float fieldW = Math.min(190, w * 0.36f);
        String before = search;
        search = ui.textField("search", search, Hammer.t("menu.search"), "search", x + w - fieldW - 32, py + 16, fieldW, 26);
        if (!before.equals(search)) ui.resetScroll("grid");

        float top = py + 56;
        float height = ph - 56 - 14;
        int cols = w >= 540 ? 3 : w >= 350 ? 2 : 1;
        float gap = 10;
        float cardW = (w - gap * (cols - 1)) / cols;
        float cardH = 78;
        int rows = (list.size() + cols - 1) / cols;
        if (list.isEmpty()) {
            d.icon("search", x + w / 2f - 12, top + height / 2f - 34, 24, Theme.DIM);
            d.textCentered(Hammer.t("menu.nothing"), x + w / 2f, top + height / 2f, 10, Theme.MUTED, Font.BOLD);
            return;
        }
        ui.beginScroll("grid", x - 4, top, w + 8, height, rows * (cardH + gap) - gap + 6);
        for (int i = 0; i < list.size(); i++) {
            float cx = x + (i % cols) * (cardW + gap);
            float cy = top + 2 + (i / cols) * (cardH + gap);
            card(ui, list.get(i), cx, cy, cardW, cardH);
        }
        ui.endScroll();
    }

    private void card(Ui ui, Module m, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean on = m.enabled();
        boolean hot = ui.hover(x, y, w, h);
        float a = ui.hoverAnim("card." + m.id, hot);
        float e = ui.anim("cardon." + m.id, on ? 1f : 0f, 14f);
        d.panel(x, y, w, h, 10, Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), Draw.mix(Draw.mix(Theme.LINE, Theme.LINE_STRONG, a), Theme.accent(), e * 0.75f));
        // icon tile
        d.rrect(x + 10, y + 10, 26, 26, 8, Draw.mix(Draw.alpha(Theme.accent(), 0.13f), Theme.accent(), e));
        d.icon(m.icon, x + 16.5f, y + 16.5f, 13, Draw.mix(Theme.accent(), Theme.INK, e));
        // a long name first gets a slightly smaller type and only then is cut – the whole name shows under the mouse
        float nameSize = d.textWidth(m.name(), 9.5f, Font.BOLD) <= w - 90 ? 9.5f : 8.4f;
        String shownName = d.ellipsis(m.name(), w - 90, nameSize, Font.BOLD);
        d.text(shownName, x + 44, y + 11 + (9.5f - nameSize) * 0.5f, nameSize, Theme.TEXT, Font.BOLD);
        if (!shownName.equals(m.name()) && ui.hover(x + 44, y + 8, w - 90, 14)) ui.tooltip(m.name());
        d.text(on ? Hammer.t("on") : Hammer.t("off"), x + 44, y + 24, 7, Draw.mix(Theme.DIM, Theme.OK, e), Font.BOLD);
        List<String> lines = d.wrap(m.description(), w - 46, 7.5f, Font.MEDIUM, 2);
        for (int i = 0; i < lines.size(); i++) d.text(lines.get(i), x + 11, y + 44 + i * 10.5f, 7.5f, Theme.DIM, Font.MEDIUM);

        boolean now = ui.toggle("toggle." + m.id, on, x + w - Ui.TOGGLE_W - 10, y + 13);
        if (now != on) m.setEnabled(now);
        if (ui.iconButton("gear." + m.id, "gear", x + w - 27, y + h - 27, 19, Hammer.t("menu.options"))) {
            if (m == Modules.styleForge) Hammer.openStyleForge(); // (its settings are a screen of their own)
            else editing = m;
            ui.resetScroll("settings");
        }
        // the star: a quick switch for this module on the pause menu's Hammer panel
        boolean fav = m.favorite();
        float sx = x + w - 49, sy = y + h - 27;
        boolean starHot = ui.hover(sx, sy, 19, 19);
        float sa = ui.hoverAnim("fav." + m.id, starHot);
        if (fav || hot) {
            // the card's own colour first, so the end of a long description never shows through the star
            int card = Draw.mix(Theme.CARD, Theme.CARD_HOVER, a);
            d.rrect(sx - 3, sy - 1, 24, 21, 5.7f, card);
            d.rrect(sx, sy, 19, 19, 5.7f, Draw.alpha(fav ? PlusBadge.GOLD : 0xFFFFFFFF, fav ? 0.14f + 0.08f * sa : 0.04f + 0.08f * sa));
            d.icon("star", sx + 4.6f, sy + 4.6f, 9.9f, fav ? PlusBadge.GOLD : Draw.mix(Theme.DIM, Theme.TEXT, sa));
        }
        if (starHot) ui.tooltip(Hammer.t(fav ? "menu.unstar" : "menu.star"));
        if (ui.click(sx, sy, 19, 19)) {
            Hammer.platform().clickSound();
            m.setFavorite(!fav);
        }
    }

    // ───────────── one module's settings ─────────────

    private void moduleSettings(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        Module m = editing;
        if (ui.iconButton("back", "back", x, py + 15, 26, Hammer.t("menu.back"))) {
            editing = null;
            return;
        }
        boolean on = m.enabled();
        d.rrect(x + 36, py + 15, 26, 26, 8, on ? Theme.accent() : Draw.alpha(Theme.accent(), 0.13f));
        d.icon(m.icon, x + 42.5f, py + 21.5f, 13, on ? Theme.INK : Theme.accent());
        d.text(m.name(), x + 70, py + 15, 13, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(m.description(), w - 164, 8, Font.MEDIUM), x + 70, py + 31, 8, Theme.DIM, Font.MEDIUM);
        boolean now = ui.toggle("toggle." + m.id, on, x + w - Ui.TOGGLE_W - 34, py + 20);
        if (now != on) m.setEnabled(now);

        float top = py + 56;
        float height = ph - 56 - 52;
        String note = m.note();
        float rowH = 32;
        SkyModule sky = m instanceof SkyModule sm ? sm : null;
        int rows = 0, heads = 0;
        for (Setting<?> s : m.settings) {
            if ((sky != null && s == sky.choice()) || !shown(s)) continue;
            rows++;
            if (s.section != null) heads++;
        }
        // a module with a part of its own above the options (the picture tiles of „Klimaty”)
        pl.hammershop.client.module.PanelHeader head = m instanceof pl.hammershop.client.module.PanelHeader h ? h : null;
        float content = rows * rowH + heads * SECTION_H + (note != null ? 34 : 0) + (sky != null ? skyGridHeight(w) + 8 : 0) + (head != null ? head.headerHeight(w) + 8 : 0) + 6;
        ui.beginScroll("settings", x - 4, top, w + 8, height, content);
        float y = top + 2;
        if (note != null) {
            d.panel(x, y, w, 26, 8, Draw.alpha(Theme.accent(), 0.08f), Draw.alpha(Theme.accent(), 0.3f));
            d.icon("info", x + 9, y + 8, 10, Theme.accentLight());
            d.textIn(d.ellipsis(note, w - 34, 8, Font.MEDIUM), x + 25, y, 26, 8, Theme.accentLight(), Font.MEDIUM);
            y += 34;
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
            if (sky != null && s == sky.choice()) continue; // the pictures above are the choice
            if (!shown(s)) continue;
            if (s.section != null) {
                d.fill(x + 2, y + SECTION_H - 9, w - 4, 1, Draw.alpha(Theme.accent(), 0.18f));
                section(d, Hammer.t("setting." + s.section), x, y + 2);
                y += SECTION_H;
            }
            if (sky != null && s == sky.paletteChoice()) paletteRow(ui, sky, x, y, w, rowH - 4);
            else settingRow(ui, s, x, y, w, rowH - 4);
            y += rowH;
        }
        if (m.settings.isEmpty() && note == null) d.text(Hammer.t("menu.no_options"), x, y + 6, 8.5f, Theme.DIM, Font.MEDIUM);
        ui.endScroll();

        float by = py + ph - 42;
        d.fill(x, by - 8, w, 1, Theme.LINE);
        if (ui.button("reset", Hammer.t("menu.reset"), "reset", x, by, 150, 28, Ui.Style.SECONDARY)) {
            m.resetSettings();
            if (m instanceof HudModule hm) hm.resetPosition();
            ui.st.closePopup();
        }
        if (m instanceof HudModule && ui.button("place", Hammer.t("menu.place"), "move", x + w - 170, by, 170, 28, Ui.Style.PRIMARY)) {
            HudEditorScreen s = new HudEditorScreen();
            s.parent = this;
            Hammer.open(s);
        }
        // modules that open a screen of their own: the same button the key gives
        String open = m == Modules.photo ? "photo.open" : m == Modules.summary ? "summary.open" : m == Modules.todo ? "todo.open" : null;
        boolean world = Hammer.game().inWorld();
        if (open != null) {
            float bw = 170;
            float bx = m instanceof HudModule ? x + 158 : x + w - bw;
            if (m instanceof HudModule) bw = Math.max(90, w - 170 - 158 - 8);
            if (ui.button("open", Hammer.t(open), m.icon, bx, by, bw, 28, m instanceof HudModule ? Ui.Style.SECONDARY : Ui.Style.PRIMARY, world && m.enabled())) {
                UiScreen s = m == Modules.photo ? new PhotoScreen() : m == Modules.summary ? new SessionScreen() : new TodoScreen();
                if (m != Modules.photo) s.parent = this; // photo mode goes straight back to the game
                Hammer.open(s);
            }
        }
        if (m instanceof pl.hammershop.client.module.feature.Crosshair ch) {
            float bw = 170;
            boolean plus = Hammer.plus();
            if (ui.button("draw", Hammer.t("crosshair.draw"), plus ? "brush" : "lock", x + w - bw, by, bw, 28, Ui.Style.PRIMARY)) {
                if (!plus) plusHint(ui);
                else {
                    CrosshairEditorScreen s = new CrosshairEditorScreen(ch);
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

    /** Niebo's palette as colour chips (dark, main and light of each): a click picks it, the name shows on hover. */
    private void paletteRow(Ui ui, SkyModule sky, float x, float y, float w, float h) {
        Draw d = ui.d;
        Setting.Choice c = sky.paletteChoice();
        boolean hot = ui.hover(x, y, w, h);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.045f : 0.022f));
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

    /** Every sky as a small picture: a click picks it (and switches Niebo on); Hammer+ ones carry a lock without it. */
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
            boolean locked = choice.locked(i);
            d.rrect(tx, ty, tileW, imgH + SKY_LABEL, 8, Draw.alpha(on ? Theme.accent() : 0xFFFFFFFF, on ? 0.16f : hot ? 0.07f : 0.03f));
            d.region("skies", texW, texH, (i % SKY_COLS) * SKY_TILE_W, (i / SKY_COLS) * SKY_TILE_H, SKY_TILE_W, SKY_TILE_H,
                    tx + 2, ty + 2, tileW - 4, imgH - 2, locked ? 0xFF8A8A8A : 0xFFFFFFFF);
            if (hot && !locked) d.fill(tx + 2, ty + 2, tileW - 4, imgH - 2, 0x14FFFFFF);
            if (locked) PlusBadge.lock(d, tx + tileW - 6, ty + 6, 13, choice.covered(i) ? "Hammer+" : Hammer.t("plus.shop_badge"));
            if (on) {
                d.frame(tx, ty, tileW, imgH + SKY_LABEL, 8, 1.5f, Theme.accent());
                d.glow(tx + tileW / 2f, ty + imgH / 2f, tileW * 0.55f, Draw.alpha(Theme.accent(), 0.12f));
            }
            String name = Hammer.t("option." + Skies.IDS[i]);
            d.textCentered(d.ellipsis(name, tileW - 8, 7.5f, Font.MEDIUM), tx + tileW / 2f, ty + imgH + 3, 7.5f,
                    on ? Theme.accentLight() : locked ? Theme.DIM : Theme.TEXT, Font.MEDIUM);
            if (ui.click(tx, ty, tileW, imgH + SKY_LABEL)) {
                if (locked) plusHint(ui, !choice.covered(i));
                else {
                    choice.set(i);
                    if (!sky.enabled()) sky.setEnabled(true);
                    Hammer.platform().clickSound();
                }
            }
        }
    }

    private void settingRow(Ui ui, Setting<?> s, float x, float y, float w, float h) {
        Draw d = ui.d;
        boolean hot = ui.hover(x, y, w, h);
        d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.045f : 0.022f));
        d.textIn(s.label(), x + 12, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
        String id = "set." + s.module.id + "." + s.id;
        float right = x + w - 12;
        if (s.premium && !Hammer.plus()) {
            PlusBadge.lock(d, right, y + (h - 16) / 2f, 16);
            if (ui.click(x, y, w, h)) plusHint(ui);
        } else if (s instanceof Setting.Bool b) {
            boolean v = ui.toggle(id, b.on(), right - Ui.TOGGLE_W, y + (h - Ui.TOGGLE_H) / 2f);
            if (v != b.on()) b.set(v);
        } else if (s instanceof Setting.Slider sl) {
            d.textRight(sl.text(), right, y + (h - d.lineHeight(8.5f, Font.BOLD)) / 2f, 8.5f, Theme.accentLight(), Font.BOLD);
            float v = ui.slider(id, sl.value(), sl.min, sl.max, sl.step, right - 46 - 150, y + (h - 14) / 2f, 150);
            if (Math.abs(v - sl.value()) > 0.0001f) sl.set(v);
        } else if (s instanceof Setting.Choice c) {
            int v = ui.choice(id, c.labels(), c.get(), right - 160, y + 3, 160, h - 6);
            if (v != c.get()) {
                if (c.locked(v)) plusHint(ui, !c.covered(v));
                else c.set(v);
            }
        } else if (s instanceof Setting.Color c) {
            int[] v = ui.color(id, c.get(), c.chroma(), c.chromaAllowed(), right - 30, y + (h - 16) / 2f);
            if (v[0] != c.get()) c.set(v[0]);
            if ((v[1] != 0) != c.chroma()) c.setChroma(v[1] != 0);
        } else if (s instanceof Setting.Text t) {
            float fw = Math.min(220, w * 0.5f);
            String v = ui.textField(id, t.get(), Hammer.t("setting." + t.placeholder), "pen", right - fw, y + 3, fw, h - 6);
            if (!v.equals(t.get())) t.set(v);
        }
    }

    // ───────────── the client's own settings ─────────────

    private void clientSettings(Ui ui, float x, float py, float w, float ph) {
        Draw d = ui.d;
        Config cfg = Hammer.config();
        Platform p = Hammer.platform();
        d.text(Hammer.t("menu.settings"), x, py + 16, 15, Theme.TEXT, Font.BOLD);
        d.text(Hammer.t("menu.settings.sub"), x, py + 35, 8, Theme.DIM, Font.MEDIUM);
        float top = py + 56;
        float height = ph - 56 - 14;
        float rowH = 32;
        ui.beginScroll("client", x - 4, top, w + 8, height, clientHeight);
        float y = top + 2;

        y = section(d, Hammer.t("settings.look"), x, y);
        // „Kuźnia stylów” has a screen of its own
        if (Modules.styleForge != null) {
            row(ui, Hammer.t("forge.title"), x, y, w, rowH - 4);
            if (ui.button("forge", Hammer.t("forge.open"), "wand", x + w - 172, y + 3, 160, rowH - 10, Ui.Style.PRIMARY)) Hammer.openStyleForge();
            y += rowH;
        }
        // accent colour
        row(ui, Hammer.t("settings.accent"), x, y, w, rowH - 4);
        float sx = x + w - 12 - Theme.ACCENT_IDS.length * 22 + 4;
        for (int i = 0; i < Theme.ACCENT_IDS.length; i++) {
            String id = Theme.ACCENT_IDS[i];
            float cx = sx + i * 22 + 9;
            float cy = y + (rowH - 4) / 2f;
            boolean sel = id.equals(cfg.accent);
            boolean hot = ui.hover(cx - 10, cy - 10, 20, 20);
            float a = ui.hoverAnim("accent." + id, hot || sel);
            if (sel) d.circle(cx, cy, 10, 0xFFFFFFFF);
            d.circle(cx, cy, 7 + 1.2f * a, Theme.accentOf(id));
            if (ui.click(cx - 10, cy - 10, 20, 20)) {
                p.clickSound();
                cfg.accent = id;
                cfg.markDirty();
            }
        }
        y += rowH;
        y = toggleRow(ui, "anim", Hammer.t("settings.animations"), cfg.animations, x, y, w, rowH, v -> cfg.animations = v);
        y = toggleRow(ui, "menu", Hammer.t("settings.custom_menu"), cfg.customMenu, x, y, w, rowH, v -> cfg.customMenu = v);
        y = toggleRow(ui, "pause", Hammer.t("settings.pause_buttons"), cfg.pauseButtons, x, y, w, rowH, v -> cfg.pauseButtons = v);
        // our own screens in place of the game's (only where this game version can)
        if (Hammer.platform().supports(Platform.Feature.PAUSE_SCREEN)) {
            y = toggleRow(ui, "pausescreen", Hammer.t("settings.pause_screen"), cfg.pauseScreen, x, y, w, rowH, v -> cfg.pauseScreen = v);
        }
        if (Hammer.platform().supports(Platform.Feature.LOADING_SCREENS)) {
            y = toggleRow(ui, "loadingscreens", Hammer.t("settings.loading_screens"), cfg.loadingScreens, x, y, w, rowH, v -> cfg.loadingScreens = v);
        }
        if (Hammer.platform().supports(Platform.Feature.WORLDS_SCREEN)) {
            y = toggleRow(ui, "worldsscreen", Hammer.t("settings.worlds_screen"), cfg.worldsScreen, x, y, w, rowH, v -> cfg.worldsScreen = v);
        }
        if (Hammer.platform().supports(Platform.Feature.REALMS_SCREEN)) {
            y = toggleRow(ui, "realmsscreen", Hammer.t("settings.realms_screen"), cfg.realmsScreen, x, y, w, rowH, v -> cfg.realmsScreen = v);
        }
        if (Hammer.platform().supports(Platform.Feature.SERVERS_SCREEN)) {
            y = toggleRow(ui, "serversscreen", Hammer.t("settings.servers_screen"), cfg.serversScreen, x, y, w, rowH, v -> cfg.serversScreen = v);
        }
        if (Hammer.platform().supports(Platform.Feature.OPTIONS_SCREEN)) {
            y = toggleRow(ui, "optionsscreen", Hammer.t("settings.options_screen"), cfg.settingsScreen, x, y, w, rowH, v -> cfg.settingsScreen = v);
        }
        String bg = plusChoice(ui, "menubg", Hammer.t("settings.menu_background"), Config.MENU_BACKGROUNDS, "bg_", cfg.menuBackgroundInUse(), x, y, w, rowH);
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
        String style = plusChoice(ui, "hudstyle", Hammer.t("settings.hud_style"), Config.HUD_STYLES, "hud_", cfg.hudStyleInUse(), x, y, w, rowH);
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
                d.panel(x + w - 12 - kw, y + 5, kw, rowH - 14, 6, 0xFF2A2017, Theme.LINE_STRONG);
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
    private String plusChoice(Ui ui, String id, String label, String[] ids, String langPrefix, String current, float x, float y, float w, float rowH) {
        row(ui, label, x, y, w, rowH - 4);
        String[] labels = new String[ids.length];
        int cur = 0;
        for (int i = 0; i < ids.length; i++) {
            labels[i] = Hammer.t("option." + langPrefix + ids[i]) + (i > 0 ? "  +" : "");
            if (ids[i].equals(current)) cur = i;
        }
        int chosen = ui.choice("cs." + id, labels, cur, x + w - 172, y + 3, 160, rowH - 10);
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
        ui.d.rrect(x, y, w, h, 8, Draw.alpha(0xFFFFFFFF, hot ? 0.045f : 0.022f));
        ui.d.textIn(label, x + 12, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
    }

    private interface BoolSetter {
        void set(boolean v);
    }

    private static float toggleRow(Ui ui, String id, String label, boolean value, float x, float y, float w, float rowH, BoolSetter setter) {
        row(ui, label, x, y, w, rowH - 4);
        boolean v = ui.toggle("cs." + id, value, x + w - 12 - Ui.TOGGLE_W, y + (rowH - 4 - Ui.TOGGLE_H) / 2f);
        if (v != value) {
            setter.set(v);
            Hammer.config().markDirty();
        }
        return y + rowH;
    }
}
