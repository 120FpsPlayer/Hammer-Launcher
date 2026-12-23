package pl.hammershop.client.screens;

import java.util.ArrayList;
import java.util.List;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.WorldEntry;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.ServerText;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.IconTint;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

/**
 * „Jeden gracz” in the Hammer look: the player's worlds as a carousel of „world blocks” (or a plain list), the picked
 * one with everything the game knows about it and the game's own actions. It is a skin: the worlds are read by the
 * game's own world screen and played, edited, deleted and re-created by that screen's own entries
 * ({@link Platform.Worlds}) – every question, backup offer and warning is still the game's.
 */
public final class WorldsScreen extends UiScreen {
    private static final String LIST = "worlds.list";
    /** Two clicks this close together (seconds) play a world. */
    private static final float DOUBLE_CLICK = 0.45f;

    private final Platform.Worlds book;
    private String search = "";
    /** The picked world's folder: it stays picked through sorting, searching and a reload. */
    private String picked;
    /** Where the carousel stands, in worlds (it springs to the picked one), and how fast it moves. */
    private float slide = Float.NaN;
    private float speed;
    /** A press on the carousel: where it began, where the carousel stood, whether the mouse has moved since. */
    private boolean dragging;
    private boolean dragged;
    private float dragX;
    private float dragSlide;
    private String lastClicked;
    private float lastClickAt = -10;
    private boolean reveal = true;

    public WorldsScreen() {
        book = Hammer.platform().worlds();
    }

    public WorldsScreen(UiScreen parent) {
        this();
        this.parent = parent;
    }

    @Override
    public void opened() {
        book.open();
    }

    @Override
    public void closed() {
        book.close();
    }

    // ───────────── what tests look at ─────────────

    public String picked() {
        return picked;
    }

    public void pick(String id) {
        picked = id;
        reveal = true;
    }

    public String search() {
        return search;
    }

    /** The worlds that fit the search, in the picked order: "name" by name, anything else as the game orders them. */
    public static List<WorldEntry> shown(List<WorldEntry> all, String search, String sort) {
        String query = ServerText.fold(search.trim());
        List<WorldEntry> out = new ArrayList<>();
        for (WorldEntry e : all) if (query.isEmpty() || ServerText.fold(e.name()).contains(query) || ServerText.fold(e.id()).contains(query)) out.add(e);
        if ("name".equals(sort)) out.sort((a, b) -> ServerText.fold(a.name()).compareTo(ServerText.fold(b.name())));
        return out;
    }

    /** „3 dni temu”, „wczoraj”, „12 min temu” – or the date once a month has passed. Empty when the game does not know. */
    public static String ago(long lastPlayed, long now) {
        if (lastPlayed <= 0) return "";
        long minutes = Math.max(0, now - lastPlayed) / 60_000L;
        if (minutes < 2) return Hammer.t("worlds.ago.now");
        if (minutes < 60) return Hammer.t("worlds.ago.min", minutes);
        long hours = minutes / 60;
        if (hours < 24) return Hammer.t("worlds.ago.hours", hours);
        long days = hours / 24;
        if (days == 1) return Hammer.t("worlds.ago.yesterday");
        if (days <= 30) return Hammer.t("worlds.ago.days", days);
        java.time.LocalDate date = java.time.Instant.ofEpochMilli(lastPlayed).atZone(java.time.ZoneId.systemDefault()).toLocalDate();
        return String.format("%02d.%02d.%d", date.getDayOfMonth(), date.getMonthValue(), date.getYear());
    }

    private static int indexOf(List<WorldEntry> list, String id) {
        if (id != null) for (int i = 0; i < list.size(); i++) if (list.get(i).id().equals(id)) return i;
        return -1;
    }

    // ───────────── the frame ─────────────

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        Config cfg = Hammer.config();
        Scene.behind(ui, Scene.Place.WORLDS);
        book.tick();

        List<WorldEntry> all = book.list();
        boolean loading = book.loading();
        List<WorldEntry> shown = shown(all, search, cfg.worldsSort);
        int at = indexOf(shown, picked);
        if (at < 0 && !shown.isEmpty()) {
            at = 0;
            picked = shown.get(0).id();
        }
        WorldEntry world = at < 0 ? null : shown.get(at);
        float m = Math.max(16, ui.w * 0.022f);
        float right = ui.w - m;

        if (keyboard(ui, shown, at, cfg, all)) return;

        // ── head: back, title and count, search, sort, view, new world ──
        float in = ui.enter(0f, 0.35f);
        d.push();
        d.translate(0, -10 * (1 - in));
        if (ui.iconButton("worlds.back", "back", m, 16, 28, Hammer.t("servers.back"))) {
            d.pop();
            Hammer.back(this);
            return;
        }
        d.rrect(m + 36, 16, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("user", m + 43, 23, 14, Theme.accentLight());
        d.text(Hammer.t("title.singleplayer"), m + 74, 15, 15, Theme.TEXT, Font.BOLD);
        String count = Hammer.t("worlds.count." + ServerText.plural(all.size()), ServersScreen.number(all.size()));
        if (loading && all.isEmpty()) count = Hammer.t("worlds.loading");
        else if (all.isEmpty()) count = Hammer.t("title.singleplayer.sub");
        else if (!search.isBlank() && !all.isEmpty()) count = Hammer.t("worlds.count.found", shown.size(), all.size());
        d.text(count, m + 74, 34, 8, Theme.MUTED, Font.MEDIUM);

        String make = Hammer.t("worlds.new");
        float makeW = d.textWidth(make, 9, Font.BOLD) + 46;
        if (ui.button("worlds.new", make, "plus", right - makeW, 16, makeW, 28, Ui.Style.PRIMARY)) {
            d.pop();
            book.create();
            return;
        }
        float x = right - makeW - 8 - 28;
        if (ui.iconButton("worlds.view", cfg.worldsList ? "grid" : "list", x, 16, 28, Hammer.t(cfg.worldsList ? "worlds.view.carousel" : "worlds.view.list"))) {
            cfg.worldsList = !cfg.worldsList;
            cfg.markDirty();
            reveal = true;
        }
        boolean byName = "name".equals(cfg.worldsSort);
        String sortName = Hammer.t(byName ? "worlds.sort.name" : "worlds.sort.recent");
        boolean wide = ui.w >= 760;
        float sortW = wide ? d.textWidth(Hammer.t("worlds.sort", sortName), 8.5f, Font.BOLD) + 40 : 28;
        x -= 8 + sortW;
        boolean sortClicked = wide ? ui.button("worlds.sort", Hammer.t("worlds.sort", sortName), "sliders", x, 16, sortW, 28, Ui.Style.SECONDARY)
                : ui.iconButton("worlds.sort", "sliders", x, 16, 28, Hammer.t("worlds.sort", sortName));
        if (sortClicked) {
            cfg.worldsSort = byName ? "recent" : "name";
            cfg.markDirty();
            reveal = true;
        }
        float searchW = Math.max(120, Math.min(230, ui.w * 0.24f));
        String before = search;
        search = ui.textField("worlds.search", search, Hammer.t("worlds.search"), "search", x - 8 - searchW, 16, searchW, 28);
        if (!before.equals(search)) reveal = true;
        d.pop();

        // ── foot: what the keys do, the game's own list ──
        float fy = ui.h - 34;
        String classic = Hammer.t("worlds.classic");
        float cw = d.textWidth(classic, 8.5f, Font.BOLD) + 40;
        if (ui.button("worlds.classic", classic, "list", right - cw, fy, cw, 24, Ui.Style.GHOST)) {
            p.showVanilla(Platform.Vanilla.SINGLEPLAYER, parent); // the game's own screen – always one click away
            return;
        }
        if (!all.isEmpty()) d.text(d.ellipsis(Hammer.t("worlds.hint"), right - cw - m - 12, 7.5f, Font.MEDIUM), m + 2, fy + 8, 7.5f, Theme.DIM, Font.MEDIUM);

        // ── the stage ──
        float top = 56;
        float barH = 96;
        float barY = ui.h - 44 - barH;
        float stageH = barY - top - 6;
        if (all.isEmpty()) {
            if (loading) loading(ui, top, ui.h - 44 - top);
            else if (empty(ui, top, ui.h - 44 - top)) return;
            return;
        }
        if (shown.isEmpty()) {
            nothingFits(ui, top, ui.h - 44 - top);
            return;
        }
        if (cfg.worldsList) {
            if (list(ui, shown, at, m, top + 4, ui.w - 2 * m, stageH - 4, all)) return;
        } else if (carousel(ui, shown, at, m, top, ui.w - 2 * m, stageH, all)) return;
        bar(ui, world, all, m, barY, ui.w - 2 * m, barH);
        reveal = false;
    }

    /** Arrows pick, Enter plays, Delete deletes (the game asks first), F5 reads the folder again. True when the screen is left. */
    private boolean keyboard(Ui ui, List<WorldEntry> shown, int at, Config cfg, List<WorldEntry> all) {
        if (ui.keyPressed(Input.KEY_F5)) book.reload();
        if (shown.isEmpty() || at < 0) return false;
        boolean typing = state.typing();
        int step = cfg.worldsList ? columns(ui.w - 2 * Math.max(16, ui.w * 0.022f)) : 1;
        int move = 0;
        if (!typing) {
            move += ui.keyCount(Input.KEY_RIGHT) - ui.keyCount(Input.KEY_LEFT);
            move += (ui.keyCount(Input.KEY_DOWN) - ui.keyCount(Input.KEY_UP)) * step;
        } else {
            move += (ui.keyCount(Input.KEY_DOWN) - ui.keyCount(Input.KEY_UP)) * step;
        }
        if (move != 0) {
            int to = Math.max(0, Math.min(shown.size() - 1, at + move));
            pick(shown.get(to).id());
        }
        WorldEntry world = shown.get(indexOf(shown, picked));
        int index = all.indexOf(world);
        if (ui.keyPressed(Input.KEY_ENTER) && world.canPlay()) {
            book.play(index);
            return true;
        }
        if (!typing && ui.keyPressed(Input.KEY_DELETE) && world.canDelete()) {
            book.delete(index);
            return true;
        }
        return false;
    }

    // ───────────── the carousel ─────────────

    private boolean carousel(Ui ui, List<WorldEntry> shown, int at, float x, float y, float w, float h, List<WorldEntry> all) {
        Draw d = ui.d;
        float in = ui.enter(0.05f, 0.45f);
        float base = Math.max(84, Math.min(h * 0.61f, 196));
        float cx = x + w / 2f;
        float cy = y + 8 + base / 2f;
        float gap = base * 0.95f;
        boolean hot = ui.hover(x, y, w, h);

        // the wheel and a drag move it; a short click picks the block under the mouse
        if (hot && ui.scroll != 0) {
            int to = Math.max(0, Math.min(shown.size() - 1, at + (ui.scroll < 0 ? 1 : -1)));
            pick(shown.get(to).id());
            at = to;
            ui.scroll = 0;
        }
        float target = at;
        if (ui.pressed && hot && ui.my < y + h - 34 && !ui.hover(x + 4, cy - 15, 30, 30) && !ui.hover(x + w - 34, cy - 15, 30, 30)) {
            dragging = true;
            dragged = false;
            dragX = ui.mx;
            dragSlide = Float.isNaN(slide) ? at : slide;
            ui.pressed = false;
        }
        String clicked = null;
        if (dragging) {
            if (Math.abs(ui.mx - dragX) > 5) dragged = true;
            if (dragged) target = Math.max(-0.4f, Math.min(shown.size() - 0.6f, dragSlide + (dragX - ui.mx) / gap));
            if (!ui.down) {
                dragging = false;
                if (dragged) {
                    at = Math.max(0, Math.min(shown.size() - 1, Math.round(target)));
                    pick(shown.get(at).id());
                    target = at;
                } else clicked = "";
            }
        }

        // the spring
        if (Float.isNaN(slide) || !Hammer.animations()) {
            slide = target;
            speed = 0;
        } else if (dragging && dragged) {
            slide = target;
            speed = 0;
        } else {
            float left = Math.min(ui.dt, 0.1f);
            while (left > 0) {
                float dt = Math.min(left, 1 / 120f);
                speed += ((target - slide) * 150f - speed * 19f) * dt;
                slide += speed * dt;
                left -= dt;
            }
            if (Math.abs(target - slide) < 0.001f && Math.abs(speed) < 0.01f) slide = target;
        }

        // far blocks first, the middle one last
        int first = Math.max(0, (int) Math.floor(slide - 3.4f));
        int last = Math.min(shown.size() - 1, (int) Math.ceil(slide + 3.4f));
        for (int ring = 4; ring >= 0; ring--) {
            for (int i = first; i <= last; i++) {
                float o = i - slide;
                float ao = Math.abs(o);
                if (Math.round(Math.min(4, ao)) != ring || ao > 3.4f) continue;
                float near = Math.min(ao, 1), mid = clamp(ao - 1), far = clamp(ao - 2);
                float size = base * (1 - 0.34f * near - 0.14f * mid - 0.08f * far) * (0.9f + 0.1f * in);
                float bx = cx + Math.signum(o) * (gap * near + base * 0.50f * mid + base * 0.40f * far + base * 0.3f * clamp(ao - 3));
                float bob = Hammer.animations() ? (float) Math.sin(ui.time * 1.25f + i * 1.7f) * 2.4f * (1 - 0.6f * near) : 0;
                float by = cy + base * 0.07f * Math.min(ao, 2f) + bob + 14 * (1 - in);
                float alpha = in * (1 - 0.30f * near - 0.26f * mid - 0.30f * far) * (1 - clamp((ao - 2.9f) * 2));
                WorldEntry e = shown.get(i);
                float focus = 1 - near;
                block(ui, e, bx, by, size, alpha, focus);
                String id = "worlds.block." + e.id();
                ui.mark(id, bx - size / 2, by - size / 2, size, size);
                if (clicked != null && clicked.isEmpty() && ui.hover(bx - size / 2, by - size / 2, size, size)) clicked = e.id();
            }
        }

        // a click on a neighbour brings it to the middle; two quick clicks on the middle one play it
        if (clicked != null && !clicked.isEmpty()) {
            boolean again = clicked.equals(lastClicked) && ui.time - lastClickAt < DOUBLE_CLICK;
            lastClicked = clicked;
            lastClickAt = ui.time;
            int to = indexOf(shown, clicked);
            if (again && clicked.equals(picked) && shown.get(to).canPlay()) {
                book.play(all.indexOf(shown.get(to)));
                return true;
            }
            pick(clicked);
            at = to;
        }

        // name and when it was played, under the middle block
        WorldEntry world = shown.get(Math.max(0, Math.min(shown.size() - 1, Math.round(slide))));
        float ty = cy + base / 2f + base * 0.13f + 8;
        float nameW = Math.min(w * 0.62f, 420);
        float settle = 1 - Math.min(1, Math.abs(slide - Math.round(slide)) * 2.4f);
        int ink = Draw.alpha(Theme.TEXT, in * (0.35f + 0.65f * settle));
        String played = playedLine(world);
        // a soft dark plate behind both lines: the scene behind them can be bright (clouds, the forge's light)
        boolean ownName = Font.BOLD.covers(world.name());
        String shownName = ownName ? d.ellipsis(world.name(), nameW, 17, Font.BOLD) : GameText.cut(d, world.name(), nameW, 13);
        float lineW = ownName ? d.textWidth(shownName, 17, Font.BOLD) : d.g.mcTextWidth(shownName) * GameText.fontPx(d, 13) / d.unit();
        float plateW = Math.max(lineW, d.textWidth(played, 8.5f, Font.BOLD)) + 44;
        d.shadow(cx - plateW / 2f, ty - 5, plateW, 42, 16, Draw.alpha(0xFF000000, 0.55f * in));
        d.rrect(cx - plateW / 2f, ty - 5, plateW, 42, 13, Draw.alpha(0xFF0C0805, 0.62f * in));
        d.frame(cx - plateW / 2f, ty - 5, plateW, 42, 13, 0.6f, Draw.alpha(Theme.LINE_STRONG, 0.5f * in));
        if (ownName) d.textCentered(shownName, cx, ty, 17, ink, Font.BOLD);
        else GameText.text(d, shownName, cx - lineW / 2f, ty + 2, 13, ink);
        d.textCentered(played, cx, ty + 22, 8.5f, Draw.alpha(0xFFDCCBB9, in * (0.3f + 0.7f * settle)), Font.BOLD);

        // where we are: a dot per world, the picked one a wide gold pill
        int dots = Math.min(shown.size(), 21);
        if (shown.size() > 1) {
            float dw = 7;
            float total = dots * dw + 10;
            float dx = cx - total / 2f;
            float dy = Math.min(y + h - 10, ty + 44);
            int firstDot = Math.max(0, Math.min(shown.size() - dots, at - dots / 2));
            for (int i = 0; i < dots; i++) {
                boolean on = firstDot + i == at;
                float ww = on ? 14 : 4;
                d.rrect(dx, dy, ww, 4, 2, on ? Draw.alpha(Theme.accent(), in) : Draw.alpha(0xFFFFFFFF, 0.22f * in));
                if (on) d.glow(dx + 7, dy + 2, 9, Draw.alpha(Theme.accent(), 0.35f * in));
                dx += ww + 3;
            }
            if (shown.size() > dots) d.textCentered((at + 1) + " / " + shown.size(), cx, dy + 8, 7, Theme.DIM, Font.MEDIUM);
        }

        // arrows at the sides
        if (arrow(ui, "worlds.prev", "back", x + 4, cy - 15, at > 0, Hammer.t("worlds.prev"))) pick(shown.get(at - 1).id());
        if (arrow(ui, "worlds.next", "right", x + w - 34, cy - 15, at < shown.size() - 1, Hammer.t("worlds.next"))) pick(shown.get(at + 1).id());
        return false;
    }

    private static float clamp(float v) {
        return Math.max(0, Math.min(1, v));
    }

    /**
     * One world as a thick tile standing in the air: the world's own picture on its face, a body cut out of the
     * picture's colour, a glow of that colour behind it. `focus` is 1 for the middle block.
     */
    private static void block(Ui ui, WorldEntry e, float cx, float cy, float size, float alpha, float focus) {
        Draw d = ui.d;
        if (alpha <= 0.01f) return;
        int tint = IconTint.of(e.icon(), Theme.accent());
        float x = cx - size / 2f, y = cy - size / 2f;
        float r = size * 0.055f;
        float depth = size * 0.13f;
        boolean alive = Hammer.animations();
        float breathe = alive ? 0.5f + 0.5f * (float) Math.sin(ui.time * 1.4f) : 0.5f;

        // the light behind it, motes of its colour rising round the picked one, and the shadow under it
        d.glow(cx, cy + depth * 0.4f, size * (0.86f + 0.07f * breathe * focus), Draw.alpha(tint, alpha * (0.12f + 0.30f * focus)));
        if (focus > 0.05f) {
            d.glow(cx, cy, size * 1.4f, Draw.alpha(tint, alpha * 0.13f * focus));
            for (int i = 0; i < 12; i++) {
                float life = alive ? (ui.time * (0.10f + 0.013f * (i % 5)) + i * 0.618f) % 1f : (i * 0.618f) % 1f;
                float mx = cx + ((i * 0.3819f) % 1f - 0.5f) * size * 1.7f + (float) Math.sin(life * 6.28f + i) * 4;
                float my = cy + size * 0.62f - life * size * 1.3f;
                float fade = (float) Math.sin(life * Math.PI) * focus * alpha;
                d.glow(mx, my, 3.2f + (i % 3), Draw.alpha(Draw.mix(tint, 0xFFFFFFFF, 0.35f), 0.55f * fade));
                d.circle(mx, my, 0.7f + (i % 2) * 0.3f, Draw.alpha(0xFFFFFFFF, 0.8f * fade));
            }
        }
        d.shadow(x + depth * 0.4f, y + depth, size, size, 14 + 10 * focus, Draw.alpha(0xFF000000, 0.42f * alpha));

        // the body: the same tile again and again down and to the right, darker towards the back
        int steps = Math.max(3, Math.round(depth / 1.6f));
        for (int k = steps; k >= 1; k--) {
            float t = k / (float) steps;
            int side = Draw.mix(Draw.mix(tint, 0xFF140C06, 0.50f), 0xFF050302, t * 0.55f);
            d.rrect(x + depth * 0.62f * t, y + depth * t, size, size, r, Draw.alpha(side, alpha));
        }
        // the rim of the face
        d.rrect(x - 1.2f, y - 1.2f, size + 2.4f, size + 2.4f, r + 1.2f, Draw.alpha(Draw.mix(tint, 0xFFFFFFFF, 0.35f), alpha * (0.35f + 0.55f * focus)));
        d.rrect(x, y, size, size, r, Draw.alpha(0xFF120C07, alpha));
        float inset = Math.max(1.5f, size * 0.022f);
        if (e.icon() != null) {
            d.image(e.icon(), 64, 64, x + inset, y + inset, size - 2 * inset, size - 2 * inset, Draw.alpha(0xFFFFFFFF, alpha));
        } else {
            d.rgradient(x + inset, y + inset, size - 2 * inset, size - 2 * inset, r, Draw.alpha(0xFF3A2A1A, alpha), Draw.alpha(0xFF17100A, alpha));
            d.glow(cx, cy, size * 0.42f, Draw.alpha(Theme.accent(), alpha * 0.22f));
            d.icon("world", cx - size * 0.21f, cy - size * 0.21f, size * 0.42f, Draw.alpha(Theme.accentLight(), alpha * 0.9f));
        }
        // glass: light from above, dusk at the bottom, dimmer when it is not the picked one
        d.gradient(x + inset, y + inset, size - 2 * inset, (size - 2 * inset) * 0.42f, Draw.alpha(0xFFFFFFFF, alpha * 0.13f), 0x00FFFFFF);
        d.gradient(x + inset, y + size * 0.6f, size - 2 * inset, size * 0.4f - inset, 0x00000000, Draw.alpha(0xFF000000, alpha * 0.38f));
        if (focus < 0.98f) d.fill(x + inset, y + inset, size - 2 * inset, size - 2 * inset, Draw.alpha(0xFF0A0603, alpha * 0.42f * (1 - focus)));

        // what the game says about it, as small badges
        float bx = x + size - 6;
        if (e.hardcore()) bx = badge(d, "skull", bx, y + 6, size, Theme.ERR, alpha);
        if (!e.canPlay()) badge(d, "lock", bx, y + 6, size, Theme.WARN, alpha);

        if (focus > 0.5f && alive) Aura.edge(ui, x - 1.2f, y - 1.2f, size + 2.4f, size + 2.4f, r + 1.2f, (focus - 0.5f) * 2 * alpha);
    }

    private static float badge(Draw d, String icon, float right, float y, float size, int colour, float alpha) {
        float s = Math.max(12, size * 0.13f);
        d.rrect(right - s, y, s, s, s * 0.3f, Draw.alpha(0xFF120C07, alpha * 0.86f));
        d.icon(icon, right - s + s * 0.2f, y + s * 0.2f, s * 0.6f, Draw.alpha(colour, alpha));
        return right - s - 3;
    }

    private static boolean arrow(Ui ui, String id, String icon, float x, float y, boolean enabled, String tip) {
        Draw d = ui.d;
        ui.mark(id, x, y, 30, 30);
        boolean hot = enabled && ui.hover(x, y, 30, 30);
        float a = ui.hoverAnim(id, hot);
        d.shadow(x, y, 30, 30, 10, Draw.alpha(0xFF000000, 0.35f));
        d.panel(x, y, 30, 30, 9, Draw.alpha(Draw.mix(Theme.CARD, Theme.CARD_HOVER, a), 0.92f), Draw.mix(Theme.LINE, Theme.accent(), a * 0.8f));
        d.icon(icon, x + 9, y + 9, 12, enabled ? Draw.mix(Theme.MUTED, Theme.accentLight(), a) : Draw.alpha(Theme.DIM, 0.45f));
        if (hot) ui.tooltip(tip);
        return enabled && ui.click(x, y, 30, 30);
    }

    private static String playedLine(WorldEntry e) {
        String ago = ago(e.lastPlayed(), System.currentTimeMillis());
        return ago.isEmpty() ? Hammer.t("worlds.played.never") : Hammer.t("worlds.played", ago);
    }

    // ───────────── the list ─────────────

    private static int columns(float w) {
        return w >= 640 ? 2 : 1;
    }

    private boolean list(Ui ui, List<WorldEntry> shown, int at, float x, float y, float w, float h, List<WorldEntry> all) {
        Draw d = ui.d;
        float in = ui.enter(0.05f, 0.4f);
        int cols = columns(w);
        float rowH = 46, gapY = 6, gapX = 8;
        float cw = (w - 8 - (cols - 1) * gapX) / cols;
        int rows = (shown.size() + cols - 1) / cols;
        float content = rows * (rowH + gapY) + 4;
        ui.beginScroll(LIST, x, y, w, h, content);
        for (int i = 0; i < shown.size(); i++) {
            WorldEntry e = shown.get(i);
            float rx = x + (i % cols) * (cw + gapX);
            float ry = y + 2 + (i / cols) * (rowH + gapY);
            boolean on = i == at;
            String id = "worlds.row." + e.id();
            ui.mark(id, rx, ry, cw, rowH);
            boolean hot = ui.hover(rx, ry, cw, rowH);
            float a = ui.hoverAnim(id, hot);
            float come = ui.enter(0.04f + Math.min(i, 14) * 0.025f, 0.3f);
            float off = (1 - come) * 16;
            int tint = IconTint.of(e.icon(), Theme.accent());
            if (on) d.shadow(rx + off, ry, cw, rowH, 14, Draw.alpha(tint, 0.20f * come));
            d.panel(rx + off, ry, cw, rowH, 9, Draw.alpha(Draw.mix(on ? 0xFF2A1E13 : Theme.CARD, Theme.CARD_HOVER, a), 0.95f * come), on ? Draw.alpha(Theme.accent(), come) : Draw.alpha(Draw.mix(Theme.LINE, Theme.LINE_STRONG, a), come));
            if (on && Hammer.animations()) Aura.edge(ui, rx + off, ry, cw, rowH, 9, come);
            smallIcon(d, e, rx + off + 6, ry + 6, rowH - 12, come);
            float tx = rx + off + rowH + 2;
            float chipsW = 0;
            String mode = e.hardcore() ? Hammer.t("worlds.hardcore") : e.mode();
            chipsW = d.textWidth(mode, 7.5f, Font.BOLD) + 14;
            float textW = cw - rowH - 14 - chipsW;
            GameText.line(d, e.name(), tx, ry + 9, 10.5f, textW, Draw.alpha(Theme.TEXT, come), Font.BOLD);
            d.text(d.ellipsis(playedLine(e) + "  ·  " + e.version(), textW, 7.5f, Font.MEDIUM), tx, ry + 26, 7.5f, Draw.alpha(Theme.MUTED, come), Font.MEDIUM);
            chip(d, mode, null, rx + off + cw - chipsW - 8, ry + 15, e.hardcore() ? Theme.ERR : Theme.accentLight(), come);
            if (ui.click(rx, ry, cw, rowH)) {
                boolean again = e.id().equals(lastClicked) && ui.time - lastClickAt < DOUBLE_CLICK;
                lastClicked = e.id();
                lastClickAt = ui.time;
                picked = e.id();
                if (again && e.canPlay()) {
                    ui.endScroll();
                    book.play(all.indexOf(e));
                    return true;
                }
            }
        }
        if (reveal && at >= 0) {
            float ry = 2 + (at / cols) * (rowH + gapY);
            ui.reveal(LIST, ry - 4, ry + rowH + 4, h);
        }
        ui.endScroll();
        return false;
    }

    private static void smallIcon(Draw d, WorldEntry e, float x, float y, float size, float alpha) {
        float r = size * 0.16f;
        d.rrect(x - 1, y - 1, size + 2, size + 2, r + 1, Draw.alpha(IconTint.of(e.icon(), Theme.accent()), 0.5f * alpha));
        if (e.icon() != null) {
            d.rrect(x, y, size, size, r, Draw.alpha(0xFF120C07, alpha));
            d.image(e.icon(), 64, 64, x + 1, y + 1, size - 2, size - 2, Draw.alpha(0xFFFFFFFF, alpha));
            return;
        }
        d.rgradient(x, y, size, size, r, Draw.alpha(0xFF3A2A1A, alpha), Draw.alpha(0xFF17100A, alpha));
        d.icon("world", x + size * 0.25f, y + size * 0.25f, size * 0.5f, Draw.alpha(Theme.accentLight(), 0.9f * alpha));
    }

    /** A small pill with a word (and an icon); returns its width. */
    private static float chip(Draw d, String text, String icon, float x, float y, int colour, float alpha) {
        float w = d.textWidth(text, 7.5f, Font.BOLD) + (icon == null ? 14 : 25);
        d.rrect(x, y, w, 16, 8, Draw.alpha(colour, 0.13f * alpha));
        d.frame(x, y, w, 16, 8, 0.6f, Draw.alpha(colour, 0.35f * alpha));
        if (icon != null) d.icon(icon, x + 6, y + 4, 8, Draw.alpha(colour, alpha));
        d.text(text, x + (icon == null ? 7 : 18), y + 4, 7.5f, Draw.alpha(colour, alpha), Font.BOLD);
        return w;
    }

    // ───────────── the picked world ─────────────

    private void bar(Ui ui, WorldEntry e, List<WorldEntry> all, float x, float y, float w, float h) {
        Draw d = ui.d;
        if (e == null) return;
        float in = ui.enter(0.12f, 0.4f);
        float off = (1 - in) * 18;
        y += off;
        int index = all.indexOf(e);
        int tint = IconTint.of(e.icon(), Theme.accent());
        Aura.panel(ui, x, y, w, h, 14, in);
        d.shadow(x, y, w, h, 22, Draw.alpha(tint, 0.10f * in));
        d.panel(x, y, w, h, 14, Draw.alpha(Theme.PANEL, 0.94f * in), Draw.alpha(Theme.LINE_STRONG, in));
        d.glow(x + 46, y + h / 2f, 70, Draw.alpha(tint, 0.13f * in));
        Aura.edge(ui, x, y, w, h, 14, in);
        smallIcon(d, e, x + 14, y + 14, h - 28, in);

        // the buttons the game's own screen has – each only when the game would let it be pressed
        float bw = Math.max(118, Math.min(170, w * 0.19f));
        // „Edytuj”, „Odtwórz”, „Usuń” in words when the bar has the room; a narrow bar keeps the icons (with a tooltip)
        String[] words = {Hammer.t("worlds.edit.short"), Hammer.t("worlds.recreate"), Hammer.t("worlds.delete.short")};
        float[] wide = new float[3];
        float wordsW = 8;
        for (int i = 0; i < 3; i++) {
            wide[i] = d.textWidth(words[i], 8, Font.BOLD) + 33;
            wordsW += wide[i];
        }
        boolean named = w - wordsW - h >= 330;
        if (named) bw = Math.max(bw, wordsW);
        float bx = x + w - 14 - bw;
        String why = e.canPlay() ? null : ServerText.plain(e.info());
        if (ui.button("worlds.play", Hammer.t("worlds.play"), "right", bx, y + 13, bw, 40, Ui.Style.HERO, e.canPlay())) book.play(index);
        else if (!e.canPlay() && ui.hover(bx, y + 13, bw, 40)) ui.tooltip(why == null || why.isBlank() ? Hammer.t("worlds.blocked") : why);
        float sy = y + 59;
        float spare = named ? (bw - wordsW) / 3f : 0;
        float w0 = named ? wide[0] + spare : (bw - 8) / 3f, w1 = named ? wide[1] + spare : w0, w2 = named ? wide[2] + spare : w0;
        if (small(ui, "worlds.edit", "pen", named ? words[0] : null, named ? null : Hammer.t("worlds.edit"), bx, sy, w0, e.canEdit(), false)) book.edit(index);
        if (small(ui, "worlds.recreate", "copy", named ? words[1] : null, Hammer.t("worlds.recreate.tip"), bx + w0 + 4, sy, w1, e.canRecreate(), false)) book.recreate(index);
        if (small(ui, "worlds.delete", "trash", named ? words[2] : null, named ? null : Hammer.t("worlds.delete"), bx + w0 + w1 + 8, sy, w2, e.canDelete(), true)) book.delete(index);

        // name, folder, what kind of world it is, and the game's own line about it
        float tx = x + h - 4;
        float tw = bx - tx - 14;
        GameText.line(d, e.name(), tx, y + 12, 13.5f, tw, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        String folder = Hammer.t("worlds.folder", e.id()) + "  ·  " + playedLine(e);
        GameText.line(d, folder, tx, y + 31, 7.5f, tw, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        float cx = tx;
        float cyy = y + 46;
        cx += chip(d, e.hardcore() ? Hammer.t("worlds.hardcore") : e.mode(), e.hardcore() ? "skull" : "cube", cx, cyy, e.hardcore() ? Theme.ERR : Theme.accentLight(), in) + 5;
        if (e.cheats() && cx - tx < tw - 110) cx += chip(d, Hammer.t("worlds.cheats"), "sliders", cx, cyy, Theme.WARN, in) + 5;
        if (!e.version().isBlank() && cx - tx < tw - 90) cx += chip(d, Hammer.t("worlds.version", e.version()), null, cx, cyy, Theme.MUTED, in) + 5;
        if (!e.canPlay() && cx - tx < tw - 60) chip(d, Hammer.t("worlds.locked"), "lock", cx, cyy, Theme.WARN, in);
        if (!e.info().isEmpty()) SpanText.line(d, e.info(), tx, y + 70, 7.5f, tw, Draw.alpha(Theme.DIM, 1f), in);
    }

    /** `word` = the button's name beside its icon; null = the icon alone, named by its tooltip. `tip` null = the name says it all. */
    private static boolean small(Ui ui, String id, String icon, String word, String tip, float x, float y, float w, boolean enabled, boolean danger) {
        Draw d = ui.d;
        ui.mark(id, x, y, w, 24);
        boolean hot = ui.hover(x, y, w, 24);
        float a = ui.hoverAnim(id, hot && enabled);
        int edge = danger ? Theme.ERR : Theme.accent();
        d.panel(x, y, w, 24, 8, Draw.mix(Theme.CARD, danger ? 0xFF3A1A16 : Theme.CARD_HOVER, a), Draw.mix(Theme.LINE, edge, a * 0.9f));
        int ink = enabled ? Draw.mix(word == null ? Theme.MUTED : 0xFFE6D8C8, danger ? Theme.ERR : Theme.accentLight(), a) : Draw.alpha(Theme.DIM, 0.4f);
        if (word == null) d.icon(icon, x + w / 2f - 5.5f, y + 6.5f, 11, ink);
        else {
            float tw = d.textWidth(word, 8, Font.BOLD);
            float sx = x + (w - tw - 15) / 2f;
            d.icon(icon, sx, y + 7, 10, ink);
            d.text(word, sx + 15, y + 8, 8, ink, Font.BOLD);
        }
        if (hot && !enabled) ui.tooltip(Hammer.t("worlds.blocked"));
        else if (hot && tip != null) ui.tooltip(tip);
        return enabled && ui.click(x, y, w, 24);
    }

    // ───────────── nothing to show ─────────────

    private void loading(Ui ui, float y, float h) {
        Draw d = ui.d;
        float cx = ui.w / 2f, cy = y + h * 0.42f;
        for (int i = -1; i <= 1; i++) {
            float size = i == 0 ? 120 : 82;
            float pulse = Hammer.animations() ? 0.5f + 0.5f * (float) Math.sin(ui.time * 3.2f - i * 0.9f) : 0.5f;
            float bx = cx + i * 128 - size / 2f;
            d.rrect(bx, cy - size / 2f, size, size, 9, Draw.alpha(0xFF2A1E13, 0.55f + 0.25f * pulse));
            d.frame(bx, cy - size / 2f, size, size, 9, 0.8f, Draw.alpha(Theme.accent(), 0.15f + 0.3f * pulse));
        }
        d.textCentered(Hammer.t("worlds.loading"), cx, cy + 82, 10, Theme.MUTED, Font.MEDIUM);
    }

    /** No world yet: one big friendly button. True when the screen is left. */
    private boolean empty(Ui ui, float y, float h) {
        Draw d = ui.d;
        float in = ui.enter(0.05f, 0.45f);
        float cx = ui.w / 2f;
        float pw = Math.min(440, ui.w - 60), ph = 210;
        float px = cx - pw / 2f, py = y + (h - ph) / 2f + (1 - in) * 14;
        Aura.panel(ui, px, py, pw, ph, 18, in);
        d.panel(px, py, pw, ph, 18, Draw.alpha(Theme.PANEL, 0.9f * in), Draw.alpha(Theme.LINE_STRONG, in));
        Aura.edge(ui, px, py, pw, ph, 18, in);
        Aura.halo(ui, cx, py + 52, 64, in, true);
        d.icon("world", cx - 17, py + 35, 34, Draw.alpha(Theme.accentLight(), in));
        d.textCentered(Hammer.t("worlds.empty.title"), cx, py + 92, 14, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        List<String> lines = d.wrap(Hammer.t("worlds.empty.text"), pw - 60, 8.5f, Font.MEDIUM, 2);
        for (int i = 0; i < lines.size(); i++) d.textCentered(lines.get(i), cx, py + 114 + i * 12, 8.5f, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
        String label = Hammer.t("worlds.empty.button");
        float bw = d.textWidth(label, 10, Font.BOLD) + 64;
        if (ui.button("worlds.first", label, "plus", cx - bw / 2f, py + 152, bw, 38, Ui.Style.HERO)) {
            book.create();
            return true;
        }
        return false;
    }

    private void nothingFits(Ui ui, float y, float h) {
        Draw d = ui.d;
        float cx = ui.w / 2f, cy = y + h * 0.40f;
        float pw = Math.min(420, ui.w - 60);
        Aura.panel(ui, cx - pw / 2f, cy - 34, pw, 128, 16, 1);
        d.panel(cx - pw / 2f, cy - 34, pw, 128, 16, Draw.alpha(Theme.PANEL, 0.9f), Theme.LINE_STRONG);
        d.glow(cx, cy, 60, Draw.alpha(Theme.accent(), 0.12f));
        d.icon("search", cx - 14, cy - 14, 28, Theme.DIM);
        d.textCentered(d.ellipsis(Hammer.t("worlds.none.title", search.trim()), pw - 40, 12, Font.BOLD), cx, cy + 26, 12, Theme.TEXT, Font.BOLD);
        String label = Hammer.t("worlds.none.clear");
        float bw = d.textWidth(label, 9, Font.BOLD) + 44;
        if (ui.button("worlds.clear", label, "close", cx - bw / 2f, cy + 50, bw, 28, Ui.Style.SECONDARY)) {
            search = "";
            ui.focus(null);
        }
    }
}
