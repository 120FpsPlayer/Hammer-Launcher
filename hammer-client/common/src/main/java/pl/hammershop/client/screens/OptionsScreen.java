package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.GameOption;
import pl.hammershop.client.api.Platform.GameScreen;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.core.WindowFrame;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;
import java.util.function.IntConsumer;
import java.util.function.IntSupplier;

/**
 * „Ustawienia gry” – the Hammer screen for the game's own options: categories on the left, the options of one as
 * rows (switches, sliders, lists) on the right, a search over all of them. Every row reads and sets the game's own
 * Options through {@link Platform.OptionBook} and they are saved the game's way; an option this game version does
 * not have has no row. The game's own screens (the full video settings, language, resource packs…) are opened the way
 * the game opens them, and its whole classic options screen is one click away.
 */
public class OptionsScreen extends UiScreen {
    public enum Category {
        VIDEO("video", "display"), SOUND("sound", "volume"), CONTROLS("controls", "gamepad"), CHAT("chat", "chat"),
        INTERFACE("interface", "access"), LANGUAGE("language", "language"), HAMMER("hammer", "hammer");

        public final String id;
        final String icon;

        Category(String id, String icon) {
            this.id = id;
            this.icon = icon;
        }
    }

    /** A group of options under one heading: the keys are those of options.txt, in the order shown. */
    private record Section(Category category, String title, String... keys) {
    }

    /**
     * Where each option goes. A key a game version does not report is simply skipped; an option the game has that is
     * not listed here lands under „Pozostałe opcje gry”, so no option is ever lost.
     */
    private static final Section[] SECTIONS = {
            new Section(Category.VIDEO, "display", "graphicsPreset", "graphicsMode", "renderDistance", "simulationDistance", "maxFps", "enableVsync", "fullscreen",
                    "exclusiveFullscreen", "guiScale", "gamma", "inactivityFpsLimit"),
            new Section(Category.VIDEO, "quality", "renderClouds", "cloudRange", "particles", "ao", "biomeBlendRadius", "entityShadows", "entityDistanceScaling",
                    "mipmapLevels", "maxAnisotropyBit", "textureFiltering", "cutoutLeaves", "improvedTransparency", "improvedFog", "weatherRadius", "vignette",
                    "chunkSectionFadeInTime", "prioritizeChunkUpdates"),
            new Section(Category.VIDEO, "effects", "fov", "fovEffectScale", "screenEffectScale", "bobView", "attackIndicator", "glintSpeed", "glintStrength",
                    "damageTiltStrength", "darknessEffectScale", "hideLightningFlashes"),
            new Section(Category.SOUND, "volume", "soundCategory_master", "soundCategory_music", "soundCategory_record", "soundCategory_weather", "soundCategory_block",
                    "soundCategory_hostile", "soundCategory_neutral", "soundCategory_player", "soundCategory_ambient", "soundCategory_voice", "soundCategory_ui"),
            new Section(Category.SOUND, "sound", "soundDevice", "showSubtitles", "directionalAudio", "musicFrequency", "musicToast"),
            new Section(Category.CONTROLS, "mouse", "mouseSensitivity", "invertYMouse", "invertXMouse", "mouseWheelSensitivity", "discrete_mouse_scroll", "rawMouseInput",
                    "touchscreen"),
            new Section(Category.CONTROLS, "movement", "autoJump", "toggleCrouch", "toggleSprint", "toggleAttack", "toggleUse", "sprintWindow", "rotateWithMinecart",
                    "operatorItemsTab"),
            new Section(Category.CHAT, "chat", "chatVisibility", "chatColors", "chatLinks", "chatLinksPrompt", "autoSuggestions", "hideMatchedNames", "onlyShowSecureChat",
                    "saveChatDrafts", "chatPreview"),
            new Section(Category.CHAT, "chatlook", "chatOpacity", "textBackgroundOpacity", "backgroundForChatOnly", "chatScale", "chatLineSpacing", "chatDelay", "chatWidth",
                    "chatHeightFocused", "chatHeightUnfocused"),
            new Section(Category.INTERFACE, "interface", "showAutosaveIndicator", "notificationDisplayTime", "menuBackgroundBlurriness", "panoramaScrollSpeed",
                    "hideSplashTexts", "darkMojangStudiosBackground", "realmsNotifications", "reducedDebugInfo", "mainHand"),
            new Section(Category.INTERFACE, "access", "narrator", "narratorHotkey", "highContrast", "highContrastBlockOutline"),
            new Section(Category.LANGUAGE, "skin", "modelPart_cape", "modelPart_jacket", "modelPart_left_sleeve", "modelPart_right_sleeve", "modelPart_left_pants_leg",
                    "modelPart_right_pants_leg", "modelPart_hat"),
    };

    private static final Set<String> PLACED = new HashSet<>();

    static {
        for (Section s : SECTIONS) PLACED.addAll(List.of(s.keys()));
    }

    /** What a row of the page is. */
    private enum Kind {
        HEAD, OPTION, LINK, FLAG, PICK
    }

    /** One thing on the page: a heading, a game option, a card that opens a screen, a Hammer switch or one with several choices. */
    private static final class Item {
        final Kind kind;
        final String id;
        String label;
        String sub;
        String icon;
        GameOption option;
        Runnable action;
        BooleanSupplier get;
        Consumer<Boolean> set;
        String[] choices;
        IntSupplier picked;
        IntConsumer pick;

        Item(Kind kind, String id) {
            this.kind = kind;
            this.id = id;
        }
    }

    private static final String PAGE = "gameopts.page";
    /** The category open last, kept while the game runs. */
    private static Category remembered = Category.VIDEO;

    private final Platform.OptionBook options;
    private Category category = remembered;
    private String search = "";
    /** The slider being dragged and where its knob is – the value is set when the mouse lets go. */
    private String dragId;
    private double dragPos;
    private boolean left;

    public OptionsScreen() {
        options = Hammer.platform().options();
    }

    public OptionsScreen(UiScreen parent) {
        this();
        this.parent = parent;
    }

    @Override
    public void closed() {
        options.save(); // as the game does when its options screen closes
    }

    @Override
    public boolean pausesGame() {
        return true; // as the game's own options screen
    }

    // ───────────── what tests look at ─────────────

    public Category category() {
        return category;
    }

    public void category(Category c) {
        category = c;
        remembered = c;
    }

    /** The ids of the game options a category shows, in order (the search, when set, goes over every category). */
    public List<String> shown() {
        List<String> ids = new ArrayList<>();
        for (Item i : items()) if (i.kind == Kind.OPTION) ids.add(i.id);
        return ids;
    }

    public void search(String text) {
        search = text;
    }

    // ───────────── what is on the page ─────────────

    private List<Item> items() {
        Map<String, GameOption> all = new LinkedHashMap<>();
        for (GameOption o : options.list()) all.put(o.id(), o);
        String q = ServerText.fold(search).trim();
        List<Item> out = new ArrayList<>();
        if (q.isEmpty()) {
            page(category, all, out);
            return out;
        }
        for (Category c : Category.values()) {
            List<Item> page = new ArrayList<>();
            page(c, all, page);
            List<Item> hits = new ArrayList<>();
            for (Item i : page) {
                if (i.kind == Kind.HEAD) continue;
                if (ServerText.fold(i.label).contains(q) || (i.kind == Kind.OPTION && ServerText.fold(i.id).contains(q))) hits.add(i);
            }
            if (hits.isEmpty()) continue;
            Item head = new Item(Kind.HEAD, "search." + c.id);
            head.label = Hammer.t("gameopts.cat." + c.id);
            head.icon = c.icon;
            out.add(head);
            out.addAll(hits);
        }
        return out;
    }

    private void page(Category c, Map<String, GameOption> all, List<Item> out) {
        links(c, out);
        for (Section s : SECTIONS) {
            if (s.category() != c) continue;
            List<Item> rows = new ArrayList<>();
            for (String key : s.keys()) {
                GameOption o = all.get(key);
                if (o != null) rows.add(option(o));
                // (newer games have this option themselves: „exclusiveFullscreen”)
                if (key.equals("fullscreen") && !all.containsKey("exclusiveFullscreen") && WindowFrame.offered())
                    rows.add(pick("borderless", WindowFrame.labels(), () -> WindowFrame.mode().ordinal(), i -> WindowFrame.pick(WindowFrame.Mode.values()[i])));
            }
            section(s.title(), rows, out);
        }
        if (c == Category.INTERFACE) {
            // options of the game we have no place for (a newer game version): never lost
            List<Item> rows = new ArrayList<>();
            for (GameOption o : all.values()) if (!PLACED.contains(o.id())) rows.add(option(o));
            section("other", rows, out);
        }
        if (c == Category.HAMMER) {
            Config cfg = Hammer.config();
            Platform p = Hammer.platform();
            List<Item> rows = new ArrayList<>();
            rows.add(flag("custom_menu", () -> cfg.customMenu, v -> cfg.customMenu = v));
            rows.add(flag("pause_buttons", () -> cfg.pauseButtons, v -> cfg.pauseButtons = v));
            if (p.supports(Platform.Feature.PAUSE_SCREEN)) rows.add(flag("pause_screen", () -> cfg.pauseScreen, v -> pl.hammershop.client.core.MenuStyle.one(() -> cfg.pauseScreen = v)));
            if (p.supports(Platform.Feature.LOADING_SCREENS)) rows.add(flag("loading_screens", () -> cfg.loadingScreens, v -> cfg.loadingScreens = v));
            if (p.supports(Platform.Feature.GAME_SCREENS)) rows.add(flag("game_screens", () -> cfg.gameScreens, v -> cfg.gameScreens = v));
            if (p.supports(Platform.Feature.WORLDS_SCREEN)) rows.add(flag("worlds_screen", () -> cfg.worldsScreen, v -> pl.hammershop.client.core.MenuStyle.one(() -> cfg.worldsScreen = v)));
            if (p.supports(Platform.Feature.REALMS_SCREEN)) rows.add(flag("realms_screen", () -> cfg.realmsScreen, v -> pl.hammershop.client.core.MenuStyle.one(() -> cfg.realmsScreen = v)));
            if (p.supports(Platform.Feature.SERVERS_SCREEN)) rows.add(flag("servers_screen", () -> cfg.serversScreen, v -> pl.hammershop.client.core.MenuStyle.one(() -> cfg.serversScreen = v)));
            rows.add(flag("options_screen", () -> cfg.settingsScreen, v -> pl.hammershop.client.core.MenuStyle.one(() -> cfg.settingsScreen = v)));
            rows.add(flag("animations", () -> cfg.animations, v -> cfg.animations = v));
            section("hammerswitch", rows, out);
        }
    }

    private static void section(String title, List<Item> rows, List<Item> out) {
        if (rows.isEmpty()) return;
        Item head = new Item(Kind.HEAD, "group." + title);
        head.label = Hammer.t("gameopts.group." + title);
        out.add(head);
        out.addAll(rows);
    }

    private static Item option(GameOption o) {
        Item i = new Item(Kind.OPTION, o.id());
        i.label = o.label();
        i.option = o;
        return i;
    }

    private static Item flag(String key, BooleanSupplier get, Consumer<Boolean> set) {
        Item i = new Item(Kind.FLAG, "hammer." + key);
        i.label = Hammer.t("settings." + key);
        i.get = get;
        i.set = set;
        return i;
    }

    private static Item pick(String key, String[] choices, IntSupplier picked, IntConsumer pick) {
        Item i = new Item(Kind.PICK, "hammer." + key);
        i.label = Hammer.t("settings." + key);
        i.choices = choices;
        i.picked = picked;
        i.pick = pick;
        return i;
    }

    /** The cards that open a screen: the game's own ones (only those this game version has) and ours. */
    private void links(Category c, List<Item> out) {
        switch (c) {
            case VIDEO -> game(out, "video", "display", GameScreen.VIDEO);
            case SOUND -> game(out, "sounds", "volume", GameScreen.SOUNDS);
            case CONTROLS -> {
                ours(out, "keys", "keystrokes", () -> open(new KeysScreen()));
                game(out, "controls", "mouse", GameScreen.CONTROLS);
            }
            case CHAT -> game(out, "chat", "chat", GameScreen.CHAT);
            case INTERFACE -> {
                game(out, "access", "access", GameScreen.ACCESSIBILITY);
                game(out, "online", "globe", GameScreen.ONLINE);
            }
            case LANGUAGE -> {
                game(out, "language", "language", GameScreen.LANGUAGE);
                game(out, "packs", "box", GameScreen.PACKS);
                game(out, "skin", "shirt", GameScreen.SKIN);
            }
            case HAMMER -> {
                ours(out, "modules", "puzzle", () -> open(new ModMenuScreen()));
                if (Hammer.game().inWorld()) ours(out, "hud", "hud", () -> open(new HudEditorScreen()));
                ours(out, "profiles", "sliders", () -> open(ModMenuScreen.settings()));
                ours(out, "keys", "keystrokes", () -> open(new KeysScreen()));
            }
        }
    }

    private void game(List<Item> out, String key, String icon, GameScreen screen) {
        if (!options.has(screen)) return;
        ours(out, key, icon, () -> {
            left = true;
            options.open(screen, this);
        });
    }

    private void ours(List<Item> out, String key, String icon, Runnable action) {
        Item i = new Item(Kind.LINK, "link." + key);
        i.label = Hammer.t("gameopts.link." + key);
        i.sub = Hammer.t("gameopts.link." + key + ".sub");
        i.icon = icon;
        i.action = action;
        out.add(i);
    }

    private void open(UiScreen screen) {
        left = true;
        screen.parent = this;
        Hammer.open(screen);
    }

    private int count(Category c, Map<String, GameOption> all) {
        List<Item> page = new ArrayList<>();
        page(c, all, page);
        int n = 0;
        for (Item i : page) if (i.kind == Kind.OPTION || i.kind == Kind.FLAG || i.kind == Kind.PICK) n++;
        return n;
    }

    // ───────────── the frame ─────────────

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        boolean world = Hammer.game().inWorld();
        if (world) Backdrop.dim(ui, 0.72f);
        else Backdrop.menu(ui, false);
        left = false;

        Map<String, GameOption> all = new LinkedHashMap<>();
        for (GameOption o : options.list()) all.put(o.id(), o);
        List<Item> items = items();
        boolean searching = !ServerText.fold(search).trim().isEmpty();

        float in = ui.enter(0f, 0.35f);
        float m = Math.max(16, ui.w * 0.022f);

        // ── head: back, title, search ──
        if (ui.iconButton("gameopts.back", "back", m, 16, 28, Hammer.t("gameopts.back"))) {
            Hammer.back(this);
            return;
        }
        d.rrect(m + 36, 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("gear", m + 43.5f, 23.5f, 13, Theme.accent());
        d.text(Hammer.t("gameopts.title"), m + 74, 14, 15, Theme.TEXT, Font.BOLD);
        int rows = 0;
        for (Item i : items) if (i.kind != Kind.HEAD) rows++;
        String sub = searching ? Hammer.t("gameopts.results." + ServerText.plural(rows), rows)
                : Hammer.t("gameopts.cat." + category.id) + "  ·  " + Hammer.t("gameopts.cat." + category.id + ".sub");
        d.text(d.ellipsis(sub, ui.w - 2 * m - 74 - 280, 8, Font.MEDIUM), m + 74, 34, 8, Theme.MUTED, Font.MEDIUM);
        float right = ui.w - m;
        float searchW = Math.max(150, Math.min(260, ui.w * 0.27f));
        String before = search;
        search = ui.textField("gameopts.search", search, Hammer.t("gameopts.search"), "search", right - searchW, 16, searchW, 28);
        if (!before.equals(search)) ui.resetScroll(PAGE);

        // ── left: the categories and the way to the game's own screen ──
        float top = 58 + (1 - in) * 10;
        float bodyH = ui.h - 58 - 16;
        float railW = Math.max(150, Math.min(190, ui.w * 0.2f));
        d.panel(m, top, railW, bodyH, 12, 0xD9130D08, Theme.LINE);
        float cy = top + 8;
        float itemH = Math.max(24, Math.min(32, (bodyH - 16 - 62) / Category.values().length - 3));
        for (Category c : Category.values()) {
            boolean on = !searching && c == category;
            boolean hot = ui.hover(m + 6, cy, railW - 12, itemH);
            String id = "gameopts.cat." + c.id;
            ui.mark(id, m + 6, cy, railW - 12, itemH);
            float a = ui.hoverAnim(id, hot || on);
            if (on) {
                d.rgradient(m + 6, cy, railW - 12, itemH, 8, Draw.alpha(Theme.accent(), 0.26f), Draw.alpha(Theme.accent(), 0.12f));
                d.rrect(m + 6, cy + 6, 2.5f, itemH - 12, 1.2f, Theme.accent());
            } else if (a > 0.01f) d.rrect(m + 6, cy, railW - 12, itemH, 8, Draw.alpha(0xFFFFFFFF, 0.05f * a));
            d.icon(c.icon, m + 17, cy + (itemH - 11) / 2f, 11, on ? Theme.accentLight() : Draw.mix(Theme.MUTED, Theme.TEXT, a));
            int n = count(c, all);
            String number = n > 0 ? Integer.toString(n) : "";
            float nw = d.textWidth(number, 7, Font.BOLD);
            d.textIn(d.ellipsis(Hammer.t(id), railW - 52 - nw, 8.5f, Font.BOLD), m + 35, cy, itemH, 8.5f, on ? Theme.TEXT : Draw.mix(Theme.MUTED, Theme.TEXT, a), Font.BOLD);
            d.textIn(number, m + railW - 14 - nw, cy, itemH, 7, on ? Theme.accentLight() : Theme.DIM, Font.BOLD);
            if (ui.click(m + 6, cy, railW - 12, itemH)) {
                p.clickSound();
                category(c);
                search = "";
                ui.resetScroll(PAGE);
            }
            cy += itemH + 3;
        }
        float fy = top + bodyH - 58;
        d.fill(m + 12, fy, railW - 24, 1, Theme.LINE);
        float ny = fy + 7;
        for (String line : d.wrap(Hammer.t("gameopts.classic.note"), railW - 24, 6.5f, Font.MEDIUM, 2)) {
            d.text(line, m + 12, ny, 6.5f, Theme.DIM, Font.MEDIUM);
            ny += 8.5f;
        }
        if (ui.button("gameopts.classic", Hammer.t("gameopts.classic"), "list", m + 8, top + bodyH - 32, railW - 16, 24, Ui.Style.GHOST)) {
            left = true;
            p.showVanilla(Platform.Vanilla.OPTIONS, parent);
            return;
        }

        // ── right: the rows ──
        float px = m + railW + 12;
        float pw = ui.w - m - px;
        d.shadow(px, top, pw, bodyH, 20, 0x88000000);
        Aura.panel(ui, px, top, pw, bodyH, 14, in);
        d.panel(px, top, pw, bodyH, 14, Theme.PANEL, Theme.LINE_STRONG);
        Aura.edge(ui, px, top, pw, bodyH, 14, in);
        if (items.isEmpty()) {
            d.icon("search", px + pw / 2f - 12, top + bodyH / 2f - 40, 24, Theme.DIM);
            d.textCentered(d.ellipsis(Hammer.t("gameopts.nothing", search.trim()), pw - 40, 10.5f, Font.BOLD), px + pw / 2f, top + bodyH / 2f - 6, 10.5f, Theme.MUTED, Font.BOLD);
            d.textCentered(d.ellipsis(Hammer.t("gameopts.nothing.sub"), pw - 40, 8, Font.MEDIUM), px + pw / 2f, top + bodyH / 2f + 12, 8, Theme.DIM, Font.MEDIUM);
            dragId = null;
            return;
        }
        rows(ui, items, px + 14, top + 4, pw - 28, bodyH - 8);
        if (dragId != null && !ui.down) dragId = null; // a slider that is no longer on the page
    }

    private void rows(Ui ui, List<Item> items, float x, float y, float w, float h) {
        Draw d = ui.d;
        int cols = w >= 520 ? 2 : 1;
        int linkCols = w >= 600 ? 3 : w >= 380 ? 2 : 1;
        float gap = 6;
        float rowH = 34;
        float linkH = 40;
        // first where everything goes, then the scroll area with exactly that height
        float[] xs = new float[items.size()];
        float[] ys = new float[items.size()];
        float[] ws = new float[items.size()];
        float cy = 8;
        int col = 0;
        Kind run = null;
        for (int i = 0; i < items.size(); i++) {
            Item it = items.get(i);
            Kind grid = it.kind == Kind.FLAG || it.kind == Kind.PICK ? Kind.OPTION : it.kind;
            if (grid != run && col > 0) { // a half-filled line of another kind ends
                cy += (run == Kind.LINK ? linkH : rowH) + gap;
                col = 0;
            }
            run = grid;
            if (it.kind == Kind.HEAD) {
                if (i > 0) cy += 6;
                xs[i] = x;
                ys[i] = cy;
                ws[i] = w;
                cy += 22;
                continue;
            }
            int n = it.kind == Kind.LINK ? linkCols : cols;
            float cw = (w - (n - 1) * gap) / n;
            xs[i] = x + col * (cw + gap);
            ys[i] = cy;
            ws[i] = cw;
            if (++col >= n) {
                col = 0;
                cy += (it.kind == Kind.LINK ? linkH : rowH) + gap;
            }
        }
        if (col > 0) cy += (run == Kind.LINK ? linkH : rowH) + gap;
        ui.beginScroll(PAGE, x - 6, y, w + 12, h, cy + 6);
        for (int i = 0; i < items.size(); i++) {
            Item it = items.get(i);
            float iy = y + ys[i];
            float ih = it.kind == Kind.HEAD ? 22 : it.kind == Kind.LINK ? linkH : rowH;
            boolean dragged = it.kind == Kind.OPTION && it.id.equals(dragId);
            if (!dragged && !d.visible(xs[i] + 4, iy + 1) && !d.visible(xs[i] + 4, iy + ih - 1)) continue;
            switch (it.kind) {
                case HEAD -> head(ui, it, xs[i], iy, ws[i]);
                case LINK -> link(ui, it, xs[i], iy, ws[i], linkH);
                case FLAG -> flag(ui, it, xs[i], iy, ws[i], rowH);
                case PICK -> pick(ui, it, xs[i], iy, ws[i], rowH);
                case OPTION -> option(ui, it.option, xs[i], iy, ws[i], rowH);
            }
            if (left) break; // a card opened another screen: this frame is over
        }
        ui.endScroll();
    }

    private static void head(Ui ui, Item it, float x, float y, float w) {
        Draw d = ui.d;
        float tx = x + 2;
        if (it.icon != null) {
            d.icon(it.icon, x + 2, y + 6, 9, Theme.accentLight());
            tx += 14;
        }
        float end = d.text(it.label.toUpperCase(java.util.Locale.ROOT), tx, y + 6.5f, 7.5f, Theme.accentLight(), Font.BOLD);
        d.fade(end + 8, y + 11, Math.max(0, x + w - end - 8), 1, Theme.LINE_STRONG, false);
    }

    private static void plate(Ui ui, String id, float x, float y, float w, float h, boolean hot) {
        float a = ui.hoverAnim(id, hot);
        ui.d.panel(x, y, w, h, 8, Draw.mix(0xFF1B140D, 0xFF261C13, a), Draw.mix(Theme.LINE, Theme.LINE_STRONG, a));
    }

    private void link(Ui ui, Item it, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "gameopts." + it.id;
        ui.mark(id, x, y, w, h);
        boolean hot = ui.hover(x, y, w, h);
        float a = ui.hoverAnim(id, hot);
        if (a > 0.01f) d.shadow(x, y + 1, w, h, 8, Draw.alpha(Theme.accent(), 0.16f * a));
        d.panel(x, y, w, h, 9, Draw.mix(0xFF20170F, 0xFF2E2217, a), Draw.mix(Theme.LINE_STRONG, Theme.accent(), a));
        d.rrect(x + 8, y + (h - 24) / 2f, 24, 24, 8, Draw.alpha(Theme.accent(), 0.14f + 0.10f * a));
        d.icon(it.icon, x + 14.5f, y + (h - 11) / 2f, 11, Theme.accent());
        d.text(d.ellipsis(it.label, w - 62, 8.5f, Font.BOLD), x + 40, y + 8, 8.5f, Theme.TEXT, Font.BOLD);
        d.text(d.ellipsis(it.sub, w - 62, 7, Font.MEDIUM), x + 40, y + 21.5f, 7, Theme.DIM, Font.MEDIUM);
        d.icon("right", x + w - 17 + 2 * a, y + (h - 9) / 2f, 9, Draw.mix(Theme.DIM, Theme.accentLight(), a));
        if (ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            it.action.run();
        }
    }

    private void flag(Ui ui, Item it, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "gameopts." + it.id;
        boolean hot = ui.hover(x, y, w, h);
        plate(ui, id + ".row", x, y, w, h, hot);
        d.textIn(d.ellipsis(it.label, w - 24 - Ui.TOGGLE_W, 8.5f, Font.MEDIUM), x + 10, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
        boolean value = it.get.getAsBoolean();
        boolean next = ui.toggle(id, value, x + w - 10 - Ui.TOGGLE_W, y + (h - Ui.TOGGLE_H) / 2f);
        if (next == value && ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            next = !value;
        }
        if (next != value) {
            it.set.accept(next);
            Hammer.config().markDirty();
        }
    }

    private void pick(Ui ui, Item it, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "gameopts." + it.id;
        plate(ui, id + ".row", x, y, w, h, ui.hover(x, y, w, h));
        float cw = Math.min(140, w * 0.46f), cx = x + w - 8 - cw;
        d.textIn(d.ellipsis(it.label, cx - x - 18, 8.5f, Font.MEDIUM), x + 10, y, h, 8.5f, Theme.TEXT, Font.MEDIUM);
        int now = it.picked.getAsInt(), next = ui.choice(id, it.choices, now, cx, y + (h - 22) / 2f, cw, 22);
        if (next != now) it.pick.accept(next);
    }

    /** One option of the game: its own name on the left, a switch, a slider or a list on the right. */
    private void option(Ui ui, GameOption o, float x, float y, float w, float h) {
        Draw d = ui.d;
        String id = "gameopts.o." + o.id();
        boolean hot = ui.hover(x, y, w, h);
        plate(ui, id + ".row", x, y, w, h, hot || o.id().equals(dragId));
        switch (o.kind()) {
            case TOGGLE -> {
                GameText.line(d, o.label(), x + 10, y + (h - 10.5f) / 2f, 8.5f, w - 24 - Ui.TOGGLE_W, Theme.TEXT, Font.MEDIUM);
                boolean value = o.position() > 0.5;
                boolean next = ui.toggle(id, value, x + w - 10 - Ui.TOGGLE_W, y + (h - Ui.TOGGLE_H) / 2f);
                if (next == value && ui.click(x, y, w, h)) {
                    Hammer.platform().clickSound();
                    next = !value;
                }
                if (next != value) options.set(o.id(), next ? 1 : 0);
            }
            case SLIDER -> {
                float sw = Math.min(130, w * 0.42f);
                float sx = x + w - 10 - sw;
                boolean drag = o.id().equals(dragId);
                boolean preset = o.id().equals("graphicsPreset"); // (one row that moves many others: it says what it leaves alone – PresetGuard)
                GameText.line(d, o.label(), x + 10, y + (h - 10.5f) / 2f - (preset ? 5 : 0), 8.5f, sx - x - 20, Theme.TEXT, Font.MEDIUM);
                if (preset) GameText.line(d, Hammer.t(Hammer.cardInside() ? "gameopts.graphics.light" : "gameopts.graphics.sub"), x + 10, y + h / 2f + 4, 6.5f, sx - x - 20, Theme.MUTED, Font.MEDIUM);
                ui.mark(id, sx, y + 17, sw, 12);
                if (dragId == null && ui.pressed && ui.hover(sx - 4, y + 14, sw + 8, 18)) {
                    dragId = o.id();
                    drag = true;
                    ui.pressed = false;
                }
                double pos = o.position();
                if (drag) {
                    pos = Math.max(0, Math.min(1, (ui.mx - sx) / sw));
                    dragPos = pos;
                }
                String value = drag ? options.preview(o.id(), pos) : o.text();
                valueText(d, value, sx, y + 5, sw, drag ? Theme.accentLight() : Theme.accent());
                // the track, filled up to the knob
                float ty = y + 22;
                d.rrect(sx, ty, sw, 3, 1.5f, 0xFF3A2E24);
                float fill = (float) (sw * pos);
                if (fill > 1) d.rgradient(sx, ty, fill, 3, 1.5f, Theme.accentLight(), Theme.accent());
                float knob = ui.anim(id + ".knob", drag || (hot && ui.hover(sx - 4, y + 14, sw + 8, 18)) ? 1f : 0f, 18f);
                if (knob > 0.01f) d.glow(sx + fill, ty + 1.5f, 9, Draw.alpha(Theme.accent(), 0.35f * knob));
                d.circle(sx + fill, ty + 1.5f, 4 + knob, 0xFFFFF1DC);
                d.circle(sx + fill, ty + 1.5f, 2.2f, Theme.accent());
                if (drag && !ui.down) {
                    // the mouse let go: now the game gets the value (a view distance is not rebuilt at every pixel)
                    options.set(o.id(), dragPos);
                    dragId = null;
                }
            }
            case CHOICE -> {
                float cw = Math.min(140, w * 0.46f);
                float cx = x + w - 8 - cw;
                GameText.line(d, o.label(), x + 10, y + (h - 10.5f) / 2f, 8.5f, cx - x - 18, Theme.TEXT, Font.MEDIUM);
                List<String> choices = o.choices();
                int index = Math.max(0, Math.min(choices.size() - 1, (int) Math.round(o.position())));
                boolean ours = true;
                for (String c : choices) ours &= Font.MEDIUM.covers(c) && Font.BOLD.covers(c);
                int next = index;
                if (ours && choices.size() > 2) next = ui.choice(id, choices.toArray(new String[0]), index, cx, y + (h - 22) / 2f, cw, 22);
                else next = cycle(ui, id, choices, index, cx, y + (h - 22) / 2f, cw, 22);
                if (next != index) options.set(o.id(), next);
            }
        }
    }

    /** The value a slider stands at, right-aligned over its track. */
    private static void valueText(Draw d, String value, float x, float y, float w, int argb) {
        if (Font.BOLD.covers(value)) {
            String s = d.ellipsis(value, w, 7.5f, Font.BOLD);
            d.textRight(s, x + w, y, 7.5f, argb, Font.BOLD);
            return;
        }
        String s = GameText.cut(d, value, w, 7);
        float tw = d.g.mcTextWidth(s) * GameText.fontPx(d, 7) / d.unit();
        GameText.text(d, s, x + w - tw, y + 0.5f, 7, argb);
    }

    /**
     * A value that changes with a click (left: the next one, right: the one before) – for two-way choices and for
     * words our own font cannot draw (the game's language may be any).
     */
    private static int cycle(Ui ui, String id, List<String> choices, int index, float x, float y, float w, float h) {
        Draw d = ui.d;
        ui.mark(id, x, y, w, h);
        boolean hot = ui.hover(x, y, w, h);
        float a = ui.hoverAnim(id, hot);
        d.panel(x, y, w, h, 6, Draw.mix(Theme.FIELD, 0xFF2A1F15, a), Draw.mix(Theme.LINE, Theme.accent(), a));
        String value = choices.isEmpty() ? "" : choices.get(index);
        if (Font.BOLD.covers(value)) d.textCentered(d.ellipsis(value, w - 26, 8, Font.BOLD), x + w / 2f, y + (h - d.lineHeight(8, Font.BOLD)) / 2f, 8, Theme.TEXT, Font.BOLD);
        else {
            String s = GameText.cut(d, value, w - 26, 7);
            float tw = d.g.mcTextWidth(s) * GameText.fontPx(d, 7) / d.unit();
            GameText.text(d, s, x + (w - tw) / 2f, y + (h - 7) / 2f, 7, Theme.TEXT);
        }
        d.icon("updown", x + w - 14, y + (h - 8) / 2f, 8, Draw.mix(Theme.DIM, Theme.accentLight(), a));
        if (choices.size() < 2) return index;
        if (ui.click(x, y, w, h)) {
            Hammer.platform().clickSound();
            return (index + 1) % choices.size();
        }
        if (hot && ui.rightPressed) {
            ui.rightPressed = false;
            Hammer.platform().clickSound();
            return (index + choices.size() - 1) % choices.size();
        }
        return index;
    }
}
