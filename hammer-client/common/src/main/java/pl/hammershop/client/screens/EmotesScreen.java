package pl.hammershop.client.screens;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.Config;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.Duo;
import pl.hammershop.client.core.Emotes;
import pl.hammershop.client.core.PetTricks;
import pl.hammershop.client.core.Sprays;
import pl.hammershop.client.core.Styles;
import pl.hammershop.client.ui.Aura;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/**
 * The emote wheel: a ring of eight slices around the Hammer logo, each with a little 3D figure that shows the moves and
 * its number – one page of {@link Emotes#PAGE} emotes. The mouse wheel, Q / E or the arrow keys (or the arrows and dots
 * on the bottom of the ring) turn to the next page; the figures swing in from that side. Hold the emote key, point at a
 * slice, let go – or tap the key and click, or press 1–8 for the slices of the page shown. The slice pointed at lights
 * up and its figure dances; its name is under the wheel. While an emote plays, „Zatrzymaj” waits in the middle.
 *
 * <p>The free emotes come first and play for everyone. Without Hammer+ the others are darker, behind a lock with a
 * „Hammer+” mark: picking one only says it is a Hammer+ emote (the slice flashes gold) – the way to Hammer+ is under the
 * wheel. One unlocked with a code in the launcher (Przedmioty na kod) plays without Hammer+, like a free one.
 *
 * <p>The page „W duecie” (with a „2” mark) holds the emotes played by two ({@link Emotes#DUO}): each slice shows
 * the pair facing each other. Picking one invites the player looked at ({@link Duo#invite}); alone in the world the
 * page says a second Hammer Client player is needed.
 *
 * <p>The page „Zwierzak” gives the player's pet the word ({@link PetTricks}): five tricks for every pet, all free,
 * each slice showing this very pet doing it; the pet and its name are in the middle. Without a pet the slices are grey,
 * other pets take turns on them, and the page says where to get one.
 *
 * <p>The last page, „Graffiti” ({@link Sprays#wheel}), sprays a picture on the wall the player looks at – no key of its own
 * needed; its last slice opens the wall with all of them. Not there where graffiti is switched off.
 */
public class EmotesScreen extends UiScreen {
    private static final int STOP = -2;
    static final EmoteFigure.Look PLUS_LOOK = new EmoteFigure.Look(0xFFF2DCC2, 0xFFE8892F, 0xFF4E3726, 0xFF20150D, PlusBadge.GOLD);
    private static final EmoteFigure.Look LOCKED_LOOK = new EmoteFigure.Look(0xFFA59C93, 0xFF7A7067, 0xFF4D4640, 0xFF26211D, 0xFF8F8478);
    /** How long the "this one comes with Hammer+" note stays (seconds). */
    private static final float NOTE_S = 2.2f;
    /** The page shown last: the wheel opens on it again (until the game is closed). */
    private static int lastPage;

    /** When the wheel was first seen (0 = not yet): on a slow computer the first frame comes long after the key. */
    private long openedAt;
    /** The key was let go once: from then on an emote is picked with a click. */
    private boolean released;
    private final float[] pose = new float[Emotes.SIZE];
    private int page;
    /** The page „Graffiti” as it is shown in this frame. */
    private java.util.List<String> sprays = java.util.List.of();
    /** When the page last turned (ui.time) and which way (1 = on, -1 = back): the figures swing in from that side. */
    private float turnedAt = -10;
    private int turnedBy;
    /** The mouse wheel's turning, gathered until it makes a whole notch (touchpads send bits of one). */
    private float wheel;
    /** The Hammer+ emote picked without Hammer+ and when (ui.time): a short note instead of playing it. */
    private String note;
    private float noteAt = -10;

    /** Opens on the page shown last time. */
    public EmotesScreen() {
        this(lastPage);
    }

    /** Opens on page `page` (0 = the first, with the free emotes). */
    public EmotesScreen(int page) {
        this.page = Math.max(0, Math.min(Emotes.pages() - 1, page));
    }

    /** The page shown now (0 = the first). */
    public int page() {
        return page;
    }

    /** The Hammer+ emote whose "comes with Hammer+" note was shown last (picked without Hammer+), or null. */
    public String note() {
        return note;
    }

    @Override
    public boolean pausesGame() {
        return false;
    }

    @Override
    public boolean blursWorld() {
        return false;
    }

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Platform p = Hammer.platform();
        boolean plus = Hammer.plus();
        boolean anim = Hammer.animations();
        float in = ui.enter(0f, 0.22f);
        if (Hammer.game().inWorld()) Backdrop.dim(ui, 0.36f * in);
        else Backdrop.menu(ui, false);

        int pages = Emotes.pages();
        int n = Emotes.PAGE;
        if (page >= pages) page = 0; // (graffiti was switched off)
        boolean petPage = page == Emotes.petPage();
        boolean sprayPage = page == Emotes.sprayPage();
        String pet = petPage ? PetTricks.pet() : null;
        float step = (float) (2 * Math.PI / n);
        // the title above, the ring with its page dots, the name under it (and the way to Hammer+ without it) – all above
        // the hotbar and the hearts when in the game
        float reserve = Hammer.game().inWorld() ? 46 / Math.max(0.01f, d.scale()) : 0;
        float under = plus ? 66 : 92;
        float room = ui.h - reserve - 10;
        float size = Math.max(60, Math.min(Math.min(190, ui.h * 0.335f), (room - 32 - under) / 2f));
        float cx = ui.w / 2f;
        float cy = 6 + Math.max(0, (room - (32 + 2 * size + under)) / 2f) + 32 + size;
        float outer = size * (0.9f + 0.1f * in);
        float inner = outer * Art.INNER;

        // the page dots sit on the bottom of the rim, mostly below it: ‹ ● ○ ○ ›
        float ph = 18;
        float pw = pages > 1 ? pagerWidth(pages, ph) : 0;
        float px = cx - pw / 2f;
        float py = cy + outer - 6;
        boolean onPager = pages > 1 && ui.hover(px - 4, py - 4, pw + 8, ph + 8);

        // turning the page: the mouse wheel (up = back), Q / E, the arrow keys
        int by = 0;
        wheel += ui.scroll;
        ui.scroll = 0;
        if (wheel >= 0.99f) by = -1;
        else if (wheel <= -0.99f) by = 1;
        if (by != 0) wheel = 0;
        if (ui.keyPressed(Input.KEY_Q) || ui.keyPressed(Input.KEY_LEFT)) by = -1;
        if (ui.keyPressed(Input.KEY_E) || ui.keyPressed(Input.KEY_RIGHT)) by = 1;
        if (by != 0 && pages > 1) {
            turn(ui, Emotes.turn(page, by), by);
            petPage = page == Emotes.petPage();
            sprayPage = page == Emotes.sprayPage();
            pet = petPage ? PetTricks.pet() : null;
        }
        sprays = sprayPage ? Sprays.wheel() : java.util.List.of();

        float dx = ui.mx - cx;
        float dy = ui.my - cy;
        float dist = (float) Math.hypot(dx, dy);
        boolean playing = Emotes.own() != null && !petPage && !sprayPage;
        int hovered = -1;
        // with Hammer+ anywhere around the ring points at a slice; without it only the ring does (the way to Hammer+ is below)
        if (!onPager && dist > inner * 0.86f && (plus || petPage || dist < outer + 6)) {
            double a = Math.atan2(dy, dx) + Math.PI / 2;
            if (a < 0) a += 2 * Math.PI;
            int k = (int) Math.round(a / step) % n;
            if (at(k) != null) hovered = k;
        } else if (playing && dist <= inner * 0.86f) hovered = STOP;

        // 1–8 on the keyboard (or the number pad) plays that slice of the page at once
        for (int k = 0; k < n; k++) {
            if (ui.keyPressed(Input.KEY_1 + k) || ui.keyPressed(Input.KEY_PAD_1 + k)) {
                String id = at(k);
                if (id != null && pick(ui, id)) return;
            }
        }

        float since = ui.time - noteAt;
        boolean noting = note != null && since < NOTE_S;

        // the ring: shade and a warm glow behind it, the slice pointed at lit in the accent colour (gold for a locked
        // one), sparks on its rim
        d.glow(cx, cy, outer * 1.5f, Draw.alpha(0xFF000000, 0.55f * in));
        d.glow(cx, cy, outer * 1.22f, Draw.alpha(Theme.accent(), 0.07f * in));
        if (Glass.on()) {
            // the wheel is a round pane; of the painted ring only its spokes and its warm shade are left
            Glass.disc(d, cx, cy, outer, in);
            Art.ring(d, cx, cy, outer, 0.42f * in);
        } else Art.ring(d, cx, cy, outer, in);
        float[] lit = new float[n];
        for (int k = 0; k < n; k++) {
            String id = at(k);
            boolean locked = id != null && locked(id, plus);
            lit[k] = ui.hoverAnim("emote.slot" + k, hovered == k);
            float light = locked ? 0.75f : petPage && pet == null ? 0.45f : 1;
            if (lit[k] > 0.01f) Art.slice(d, k, cx, cy, outer, Draw.alpha(locked ? PlusBadge.GOLD : Theme.accent(), lit[k] * in * light));
            // the Hammer+ emote just picked without it: its slice flashes gold
            if (noting && !petPage && id != null && id.equals(note) && since < 0.7f) Art.slice(d, k, cx, cy, outer, Draw.alpha(PlusBadge.GOLD, 0.8f * (1 - since / 0.7f) * in));
        }
        if (hovered >= 0 && anim && (!petPage || pet != null)) {
            int spark = locked(at(hovered), plus) ? PlusBadge.GOLD_LIGHT : Theme.accentLight();
            embers(ui, cx, cy, outer, -Math.PI / 2 + hovered * step, step, spark, in);
        }
        orbit(ui, cx, cy, outer + 6, in);

        // the figures and their numbers; after a page turn they swing in from the side it turned to
        float swing = anim ? ease((ui.time - turnedAt) / 0.32f) : 1;
        float mid = (outer + inner) / 2f + outer * 0.015f;
        for (int k = 0; k < n; k++) {
            String id = at(k);
            float h = lit[k];
            double a = -Math.PI / 2 + k * step;
            if (id == null) {
                // an empty slot of a page: a faint spark where a figure would stand
                float ex = cx + (float) Math.cos(a) * mid;
                float ey = cy + (float) Math.sin(a) * mid;
                d.glow(ex, ey, 7, Draw.alpha(Theme.accentLight(), 0.12f * in * swing));
                d.circle(ex, ey, 1.4f, Draw.alpha(Theme.DIM, 0.6f * in * swing));
                continue;
            }
            boolean locked = locked(id, plus);
            boolean hot = hovered == k;
            double fa = a - turnedBy * (1 - swing) * step * 0.55;
            float fade = in * (0.3f + 0.7f * swing);
            float sx = cx + (float) Math.cos(fa) * mid;
            float sy = cy + (float) Math.sin(fa) * mid;
            if (noting && id.equals(note) && since < 0.45f && anim) sx += (float) Math.sin(since * 55) * 2.4f * (1 - since / 0.45f);
            if (petPage) {
                // the pet doing this trick; without one, others take turns, grey
                float ps = (outer - inner) * 0.7f;
                float label = Math.max(6.5f, Math.min(8, outer * 0.066f));
                trick(ui, id, pet, k, hot && pet != null ? ui.time : -1, sx, sy - label * 0.75f, ps, h, fade);
                boolean up = "sit".equals(id) && pet != null && PetTricks.sitting();
                d.textCentered(Hammer.t(up ? "trick.stand" : "trick." + id), sx, sy + ps / 2f - label * 0.55f, label,
                    Draw.alpha(Draw.mix(pet == null ? Theme.DIM : Theme.MUTED, pet == null ? Theme.MUTED : Theme.TEXT, h), fade), Font.BOLD);
                double na = a - step * 0.36;
                float nr = outer - Math.max(10, outer * 0.08f);
                d.textCentered(String.valueOf(k + 1), cx + (float) Math.cos(na) * nr, cy + (float) Math.sin(na) * nr - 4.5f, 8.5f,
                    Draw.alpha(Draw.mix(Theme.DIM, Theme.accentLight(), h), in), Font.BOLD);
                continue;
            }
            if (sprayPage) {
                // a picture on its slice, the picked one in a ring of light; the last slice: all of them
                float ps = (outer - inner) * (Sprays.ALL.equals(id) ? 0.4f : 0.66f) * (1 + 0.09f * h);
                boolean picked = id.equals(Sprays.chosen());
                int glow = Sprays.ALL.equals(id) ? Theme.accentLight() : 0xFF000000 | Sprays.colors(id)[0];
                if (h > 0.01f || picked) d.glow(sx, sy, (outer - inner) * 0.56f, Draw.alpha(glow, (0.3f * h + (picked ? 0.16f : 0)) * fade));
                if (Sprays.ALL.equals(id)) {
                    d.icon("palette", sx - ps / 2f, sy - ps * 0.68f, ps, Draw.alpha(Draw.mix(Theme.MUTED, Theme.accentLight(), h), fade));
                    d.textCentered(Hammer.t("spray.all"), sx, sy + ps * 0.46f, Math.max(6.5f, Math.min(8, outer * 0.066f)), Draw.alpha(Draw.mix(Theme.MUTED, Theme.TEXT, h), fade), Font.BOLD);
                } else {
                    float up = locked ? ps * 0.1f : 0;
                    if (picked) d.ring(sx, sy - up, ps * 0.6f, Draw.alpha(Theme.accent(), 0.85f * fade));
                    SpraysScreen.picture(d, id, sx - ps / 2f, sy - ps / 2f - up, ps, Draw.alpha(locked ? 0xFF6E6A66 : 0xFFFFFFFF, (0.86f + 0.14f * h) * fade));
                    if (locked) lockMark(d, Sprays.inPlus(id), sx, sy + ps * 0.3f, Math.max(0.6f, Math.min(1.1f, ps / 58f)), fade);
                }
                double na = a - step * 0.36;
                float nr = outer - Math.max(10, outer * 0.08f);
                d.textCentered(String.valueOf(k + 1), cx + (float) Math.cos(na) * nr, cy + (float) Math.sin(na) * nr - 4.5f, 8.5f,
                    Draw.alpha(Draw.mix(Theme.DIM, locked ? PlusBadge.GOLD : Theme.accentLight(), h), in), Font.BOLD);
                continue;
            }
            if (Emotes.duo(id) || Emotes.crew(id)) {
                // a pair facing each other, the „2” mark by them
                float tall = (outer - inner) * 0.6f * (1 + 0.07f * h);
                if (h > 0.01f) d.glow(sx, sy, (outer - inner) * 0.6f, Draw.alpha(locked ? PlusBadge.GOLD : Theme.accentLight(), (locked ? 0.14f : 0.2f) * h * fade));
                float when = hot ? ui.time % (Emotes.length(id) / 1000f) : Emotes.still(id);
                if (Emotes.crew(id)) crowd(d, id, when, sx, sy - (locked ? tall * 0.12f : 0), tall, locked, (0.8f + 0.2f * h) * fade);
                else pair(d, id, when, sx, sy - (locked ? tall * 0.12f : 0), tall, locked, (0.8f + 0.2f * h) * fade);
                if (Emotes.crew(id)) crewMark(d, sx + tall * 0.62f, sy - tall * 0.62f, 0.85f, fade);
                else twoMark(d, sx + tall * 0.62f, sy - tall * 0.62f, 0.85f, fade);
                if (locked) lockMark(d, Emotes.inPlus(id, Hammer.config()), sx, sy + tall * 0.4f, Math.max(0.6f, Math.min(1.1f, tall / 46f)), fade);
                double na = a - step * 0.36;
                float nr = outer - Math.max(10, outer * 0.08f);
                d.textCentered(String.valueOf(k + 1), cx + (float) Math.cos(na) * nr, cy + (float) Math.sin(na) * nr - 4.5f, 8.5f,
                    Draw.alpha(Draw.mix(Theme.DIM, locked ? PlusBadge.GOLD : Theme.accentLight(), h), in), Font.BOLD);
                continue;
            }
            // the figure pointed at plays its emote, the others hold their most telling moment
            float len = Emotes.length(id) / 1000f;
            float t = hot ? (ui.time % len) : Emotes.still(id) + (anim ? (float) Math.sin(ui.time * 1.3 + k) * 0.035f : 0);
            Emotes.pose(id, t, pose);
            if (!hot) pose[Emotes.WEIGHT] = 1;
            if (h > 0.01f) d.glow(sx, sy, (outer - inner) * 0.55f, Draw.alpha(locked ? PlusBadge.GOLD : Theme.accentLight(), (locked ? 0.14f : 0.2f) * h * fade));
            float yaw = -0.45f + (hot && anim ? 0.28f * (float) Math.sin(ui.time * 1.5f) : 0);
            float tall = (outer - inner) * 0.68f * (1 + 0.07f * h);
            // a locked figure stands a little higher: its „Hammer+” mark goes at its feet, clear of the rim and the page dots
            EmoteFigure.draw(d, pose, sx, sy - (locked ? tall * 0.1f : 0), tall, yaw, locked ? LOCKED_LOOK : PLUS_LOOK, (0.8f + 0.2f * h) * fade * (locked ? 0.88f : 1));
            if (locked) lockMark(d, Emotes.inPlus(id, Hammer.config()), sx, sy + tall * 0.35f, Math.max(0.6f, Math.min(1.1f, tall / 62f)), fade);
            double na = a - step * 0.36;
            float nr = outer - Math.max(10, outer * 0.08f);
            d.textCentered(String.valueOf(k + 1), cx + (float) Math.cos(na) * nr, cy + (float) Math.sin(na) * nr - 4.5f, 8.5f,
                Draw.alpha(Draw.mix(Theme.DIM, locked ? PlusBadge.GOLD : Theme.accentLight(), h), in), Font.BOLD);
        }

        // the middle: the Hammer logo floating in its halo; while an emote plays, the stop button under it
        float bob = anim ? (float) Math.sin(ui.time * 1.6) * outer * 0.012f : 0;
        Aura.halo(ui, cx, cy, inner * 0.95f, in, true);
        float logo = inner * (playing ? 0.9f : 1.2f);
        float logoY = cy - logo / 2f + bob - (playing ? inner * 0.24f : 0);
        if (petPage) {
            // … on the pet's page the pet itself, with its name
            float ps = inner * 1.16f;
            float name = Math.max(8, Math.min(11, inner * 0.2f));
            float py0 = cy - inner * 0.14f + bob;
            if (pet != null) PetTricks.picture(d, pet, "sit", cx, py0, ps, Draw.alpha(0xFFFFFFFF, in));
            else d.icon("pet", cx - inner * 0.3f, py0 - inner * 0.34f, inner * 0.6f, Draw.alpha(Theme.DIM, in));
            String called = pet != null ? Cosmetics.called(Cosmetics.PET, pet) : Hammer.t("emotes.pet.none");
            // (a long name gets smaller letters rather than the rim)
            float widest = inner * 1.5f;
            float cw = d.textWidth(called, name, Font.BOLD);
            if (cw > widest) name *= widest / cw;
            d.textCentered(called, cx, cy + inner * 0.47f, name, Draw.alpha(pet != null ? Theme.TEXT : Theme.MUTED, in), Font.BOLD);
        } else d.logo(cx - logo / 2f, logoY, logo, Draw.alpha(0xFFFFFFFF, in));
        if (playing) {
            float hs = ui.hoverAnim("emote.stop", hovered == STOP);
            String label = Hammer.t("emotes.stop");
            float bw = d.textWidth(label, 8, Font.BOLD) + 32;
            float bh = 20;
            float bx = cx - bw / 2f;
            float bty = cy + inner * 0.22f;
            if (hs > 0.01f) d.shadow(bx, bty, bw, bh, 6, Draw.alpha(Theme.ERR, 0.3f * hs * in));
            d.panel(bx, bty, bw, bh, bh / 2f, Draw.alpha(Draw.mix(0xFF2A1712, 0xFF5A2018, hs), in), Draw.alpha(Draw.mix(Theme.LINE_STRONG, Theme.ERR, hs), in));
            d.icon("close", bx + 10, bty + 6, 8, Draw.alpha(Draw.mix(Theme.MUTED, 0xFFFFC9C9, hs), in));
            d.textIn(label, bx + 22, bty, bh, 8, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            if (hovered == STOP && ui.click(0, 0, ui.w, ui.h)) {
                Emotes.stop();
                Hammer.back(this);
                return;
            }
        }

        // the page dots over the bottom of the rim; a click on an arrow or a dot turns the page
        if (pages > 1) {
            int to = pager(ui, px, py, pw, ph, in);
            if (to >= 0 && to != page) turn(ui, to, to > page ? 1 : -1);
        }

        // above the wheel: what this is and its key
        boolean crewPage = page == Emotes.crewPage(), duoPage = page == Emotes.duoPage() || crewPage;
        String title = Hammer.t(crewPage ? "emotes.crew.title" : duoPage ? "emotes.duo.title" : petPage ? "emotes.pet.title" : sprayPage ? "spray.title" : page * Emotes.PAGE >= Emotes.IDS.size() ? "emotes.season.title" : "emotes.title");
        String key = p.keyName(Keys.EMOTES.id);
        float kw = Math.max(16, d.textWidth(key, 7.5f, Font.BOLD) + 10);
        float tw = d.textWidth(title, 9, Font.BOLD) + kw + 44;
        float tx = cx - tw / 2f;
        float ty = cy - outer - 32;
        d.shadow(tx, ty, tw, 22, 8, Draw.alpha(0xFF000000, 0.35f * in));
        d.panel(tx, ty, tw, 22, 11, Draw.alpha(Theme.PANEL_SOLID, 0.92f * in), Draw.alpha(duoPage || petPage || sprayPage ? Draw.mix(Theme.LINE_STRONG, Theme.accent(), 0.5f) : Theme.LINE_STRONG, in));
        if (crewPage) crewMark(d, tx + 15, ty + 11, 1, in);
        else if (duoPage) twoMark(d, tx + 15, ty + 11, 1, in);
        else d.icon(petPage ? "pet" : sprayPage ? "palette" : "emote", tx + 10, ty + 6, 10, Draw.alpha(Theme.accent(), in));
        d.textIn(title, tx + 25, ty, 22, 9, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        float kx = tx + tw - kw - 8;
        d.panel(kx, ty + 4, kw, 14, 4, Draw.alpha(0xFF2A2017, in), Draw.alpha(Theme.LINE_STRONG, in));
        d.textCentered(key, kx + kw / 2f, ty + 4 + (14 - d.lineHeight(7.5f, Font.BOLD)) / 2f, 7.5f, Draw.alpha(Theme.MUTED, in), Font.BOLD);

        // under the wheel: the name of the emote pointed at (or just picked without Hammer+), or how to use the wheel
        float below = cy + outer + ph + 2;
        if (petPage) {
            petLines(ui, pet, hovered >= 0 ? at(hovered) : null, key, cx, below, noting && anim && since < 0.4f ? (float) Math.sin(since * 50) * 3 * (1 - since / 0.4f) : 0, in);
        } else if (sprayPage) {
            sprayLines(ui, noting ? note : hovered >= 0 ? at(hovered) : null, key, cx, below, noting && anim && since < 0.4f ? (float) Math.sin(since * 50) * 3 * (1 - since / 0.4f) : 0, in);
        } else if (noting) {
            float k = Math.min(1, since / 0.12f) * Math.min(1, (NOTE_S - since) / 0.3f);
            float shake = anim && since < 0.4f ? (float) Math.sin(since * 50) * 3 * (1 - since / 0.4f) : 0;
            d.textCentered(Hammer.t("emote." + note), cx, below, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            lockLine(d, cx + shake, below + 24, lockText(note), k * in);
        } else if (hovered >= 0) {
            String id = Emotes.at(page, hovered);
            d.textCentered(Hammer.t("emote." + id), cx, below, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            boolean many = Emotes.crew(id), two = Emotes.duo(id) || many;
            if (locked(id, plus)) lockLine(d, cx, below + 24, lockText(id), in);
            else if (two && Hammer.game().alone()) d.textCentered(Hammer.t(many ? "emotes.crew.alone" : "emotes.duo.alone"), cx, below + 24, 7.5f, Draw.alpha(Theme.accentLight(), in), Font.MEDIUM);
            else if (two) d.textCentered(Hammer.t(many ? released ? "emotes.crew.click" : "emotes.crew.release" : released ? "emotes.duo.click" : "emotes.duo.release", key), cx, below + 24, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
            else d.textCentered(Hammer.t(released ? "emotes.click" : "emotes.release", key), cx, below + 24, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
        } else if (hovered == STOP) {
            d.textCentered(Hammer.t("emotes.stop"), cx, below, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        } else if (duoPage) {
            boolean alone = Hammer.game().alone();
            d.textCentered(Hammer.t(alone ? crewPage ? "emotes.crew.alone" : "emotes.duo.alone" : crewPage ? "emotes.crew.hint" : "emotes.duo.hint"), cx, below + 3, 8, Draw.alpha(alone ? Theme.accentLight() : Theme.MUTED, in), Font.MEDIUM);
            d.textCentered(Hammer.t("emotes.pages"), cx, below + 19, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
        } else {
            d.textCentered(Hammer.t("emotes.hint"), cx, below + 3, 8, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            if (pages > 1) d.textCentered(Hammer.t("emotes.pages"), cx, below + 19, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
        }

        // without Hammer+: the way to it, always at the bottom (every trick of a pet is free: not there)
        if (!plus && !petPage) {
            String text = Hammer.t(sprayPage ? "spray.more" : "emotes.more");
            Config c = Hammer.config();
            boolean shop = c != null && !c.plusShopUrl().isEmpty();
            String label = Hammer.t("plus.get");
            float bh = 22;
            float bw = shop ? d.textWidth(label, 8.5f, Font.BOLD) + 40 : 0;
            float badge = PlusBadge.width(d, 14);
            float textW = d.textWidth(text, 8.5f, Font.BOLD);
            float rowW = badge + 7 + textW + (shop ? 12 + bw : 0);
            float rx = cx - rowW / 2f;
            float ry = below + 46;
            PlusBadge.draw(d, rx, ry + (bh - 14) / 2f, 14, in);
            d.textIn(text, rx + badge + 7, ry, bh, 8.5f, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            if (shop && ui.button("emotes.plus", label, "crown", rx + rowW - bw, ry, bw, bh, Ui.Style.HERO)) {
                p.openUrl(c.plusShopUrl());
                Hammer.back(this);
                return;
            }
        }

        // a click on a slice plays it (a locked one without Hammer+: the note)
        if (hovered >= 0 && ui.click(0, 0, ui.w, ui.h)) {
            if (pick(ui, at(hovered))) return;
        }

        // let go of the key on an emote → it plays; a quick tap leaves the wheel open for a click
        // (a key already up in the first frame was a tap, however long that frame took)
        long now = System.currentTimeMillis();
        boolean first = openedAt == 0;
        if (first) openedAt = now;
        if (!released && !p.keyDownNow(Keys.EMOTES.id)) {
            released = true;
            if (!first && now - openedAt > 230) {
                if (hovered >= 0) {
                    if (pick(ui, at(hovered))) return;
                } else if (hovered == STOP) {
                    Emotes.stop();
                    Hammer.back(this);
                    return;
                } else if (plus || dist <= inner * 0.86f) {
                    Hammer.back(this); // held and let go in the middle: nothing picked (without Hammer+ the way to it below stays)
                }
            }
        }
    }

    /** What is on slice `k` of the page shown: an emote, on „Zwierzak” a trick, on „Graffiti” a picture; null for an empty one. */
    private String at(int k) {
        if (page == Emotes.sprayPage()) return k >= 0 && k < sprays.size() ? sprays.get(k) : null;
        return page == Emotes.petPage() ? PetTricks.at(k) : Emotes.at(page, k);
    }

    /** The pet of slice `k` when the player has none: they take turns, a different one on every slice. */
    private static String guest(Ui ui, int k) {
        java.util.List<String> all = PetTricks.pets();
        int turn = Hammer.animations() ? (int) (ui.time / 2.4f) : 0;
        return all.get((turn * 5 + k * 3) % all.size());
    }

    /**
     * A trick's slice: the pet in the middle of it. The one pointed at (`t` ≥ 0) moves a little – sits down, turns,
     * hops, sways, its heart beats. Without a pet: a grey guest.
     */
    private static void trick(Ui ui, String id, String pet, int k, float t, float x, float y, float size, float h, float alpha) {
        Draw d = ui.d;
        boolean anim = Hammer.animations();
        String who = pet != null ? pet : guest(ui, k);
        if (h > 0.01f && pet != null) d.glow(x, y, size * 0.62f, Draw.alpha(Theme.accentLight(), 0.22f * h * alpha));
        float wide = 1;
        float tall = 1;
        float up = anim ? (float) Math.sin(ui.time * 1.4 + k * 1.3) * 0.012f : 0;
        float side = 0;
        if (t >= 0 && anim) {
            float s = (float) Math.sin(t * 2 * Math.PI);
            switch (id) {
                case "sit" -> tall = 0.96f + 0.04f * (float) Math.cos(t * 2.4 * Math.PI);
                case "spin" -> wide = 0.35f + 0.65f * Math.abs((float) Math.cos(t * 1.5 * Math.PI));
                case "flip" -> {
                    up += 0.13f * Math.abs((float) Math.sin(t * 1.4 * Math.PI));
                    tall = 1 + 0.07f * (float) Math.sin(t * 2.8 * Math.PI);
                    wide = 2 - tall;
                }
                case "dance" -> {
                    side = 0.07f * s;
                    up += 0.06f * Math.abs(s);
                    tall = 1 - 0.05f * (float) Math.cos(t * 4 * Math.PI);
                }
                default -> {
                    float beat = (float) Math.pow(Math.max(0, Math.sin(t * 2.6 * Math.PI)), 3);
                    wide = tall = 1 + 0.09f * beat;
                }
            }
        }
        float at = size * (1 + 0.08f * h);
        PetTricks.picture(d, who, id, x + side * size, y - up * size, at * wide, at * tall, Draw.alpha(pet != null ? 0xFFFFFFFF : 0xFF857B72, (pet != null ? 0.86f + 0.14f * h : 0.5f) * alpha));
        if (t >= 0 && anim && "love".equals(id)) {
            // little hearts going up from it
            for (int i = 0; i < 3; i++) {
                float f = (t * 0.7f + i / 3f) % 1;
                float s = size * 0.13f * (1 - 0.4f * f);
                d.icon("heart", x + size * (0.34f * (i - 1) + 0.05f * (float) Math.sin(f * 7 + i)) - s / 2, y - size * (0.12f + 0.5f * f), s, Draw.alpha(0xFFFF5C80, (float) Math.sin(Math.PI * f) * h * alpha));
            }
        }
    }

    /** Under the pet's page: the trick pointed at and how to pick it – or where a pet comes from. */
    private void petLines(Ui ui, String pet, String trick, String key, float cx, float y, float shake, float in) {
        Draw d = ui.d;
        if (pet == null) {
            d.textCentered(Hammer.t("emotes.pet.get"), cx + shake, y + 2, 11, Draw.alpha(Theme.TEXT, in), Font.BOLD);
            d.textCentered(Hammer.t("emotes.pet.where"), cx + shake, y + 21, 8, Draw.alpha(Theme.accentLight(), in), Font.MEDIUM);
            return;
        }
        if (trick == null) {
            d.textCentered(Hammer.t("emotes.pet.hint"), cx, y + 3, 8, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            d.textCentered(Hammer.t("emotes.pet.along"), cx, y + 19, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
            return;
        }
        boolean up = "sit".equals(trick) && PetTricks.sitting();
        d.textCentered(Hammer.t(up ? "trick.stand" : "trick." + trick), cx, y, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        String how = Hammer.t(released ? "emotes.pet.click" : "emotes.pet.release", key);
        d.textCentered("sit".equals(trick) && !up ? how + " – " + Hammer.t("emotes.pet.stays") : how, cx, y + 24, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
    }

    /** Under the page „Graffiti”: the picture pointed at and how to spray it, or how the page works. */
    private void sprayLines(Ui ui, String id, String key, float cx, float y, float shake, float in) {
        Draw d = ui.d;
        if (id == null) {
            d.textCentered(Hammer.t("emotes.spray.hint"), cx, y + 3, 8, Draw.alpha(Theme.MUTED, in), Font.MEDIUM);
            d.textCentered(Hammer.t("spray.key", Hammer.platform().keyName(Keys.SPRAY.id)), cx, y + 19, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
            return;
        }
        boolean all = Sprays.ALL.equals(id);
        d.textCentered(Hammer.t(all ? "spray.all.title" : "spray." + id), cx, y, 17, Draw.alpha(Theme.TEXT, in), Font.BOLD);
        if (!all && !Styles.maySpray(Hammer.config(), id, Hammer.plus())) lockLine(d, cx + shake, y + 24, Hammer.t(Sprays.inPlus(id) ? "spray.locked" : "spray.shop"), in);
        else d.textCentered(all ? Hammer.t("spray.all.how") : Hammer.t(released ? "emotes.spray.click" : "emotes.spray.release", key), cx, y + 24, 7.5f, Draw.alpha(Theme.DIM, in), Font.MEDIUM);
    }

    /** A Hammer+ emote the player cannot play, or a picture they cannot spray (no Hammer+ running, not owned through a code). */
    private static boolean locked(String id, boolean plus) {
        if (Sprays.ALL.equals(id)) return false;
        if (Styles.valid(Styles.SPRAY, id) != null) return !Styles.maySpray(Hammer.config(), id, plus);
        return !PetTricks.known(id) && !Emotes.allowed(id, plus, Hammer.config());
    }

    /** Plays an emote and closes the wheel – true. A Hammer+ one without Hammer+ only shows the note and stays – false. */
    private boolean pick(Ui ui, String id) {
        if (!Emotes.available()) {
            Hammer.back(this);
            return true;
        }
        if (page == Emotes.sprayPage()) {
            if (Sprays.ALL.equals(id)) {
                Hammer.platform().clickSound();
                Hammer.open(new SpraysScreen(true));
                return true;
            }
            if (locked(id, Hammer.plus())) {
                note = id;
                noteAt = ui.time;
                released = true;
                return false;
            }
            Hammer.platform().clickSound();
            Hammer.back(this);
            Sprays.fromWheel(id);
            return true;
        }
        if (page == Emotes.petPage()) {
            if (PetTricks.pet() == null) {
                // nobody to give the word to: the line that says where a pet comes from shakes
                note = id;
                noteAt = ui.time;
                released = true;
                return false;
            }
            if (!PetTricks.give(id)) return false; // (one word at a time)
            Hammer.platform().clickSound();
            Hammer.back(this);
            return true;
        }
        if (!Emotes.unlocked(id)) {
            note = id;
            noteAt = ui.time;
            released = true; // from now on the wheel waits for a click
            return false;
        }
        Hammer.platform().clickSound();
        if (Emotes.duo(id)) Duo.invite(id);
        else if (Emotes.crew(id)) Duo.call(id);
        else Emotes.play(id);
        Hammer.back(this);
        return true;
    }

    /**
     * A duo emote's slice: the two figures a step apart, turned to each other (the inviter on the left, who accepted on
     * the right – mirrored, as each plays their own half), stepping in as the emote has them. `t`: the moment shown.
     */
    private void pair(Draw d, String id, float t, float x, float y, float tall, boolean locked, float alpha) {
        // as far apart as two players a little over arm's length: the step in brings their hands together
        double apart = Duo.contact(id) + 0.7;
        float reach = Duo.reach(id, apart);
        float gap = (float) (apart * tall / 2f * 0.9f);
        EmoteFigure.Look look = locked ? LOCKED_LOOK : PLUS_LOOK;
        for (int role = 0; role < 2; role++) {
            Emotes.pose(id, t, role, pose);
            pose[Emotes.WEIGHT] = 1;
            pose[Emotes.FACE] = 0;
            pose[Emotes.STEP] = (Float.isNaN(pose[Emotes.STEP]) ? 0 : pose[Emotes.STEP]) * reach;
            float side = role == 0 ? -1 : 1;
            // turned to the other one, a little towards us so both faces show
            float yaw = side * ((float) Math.PI / 2 - 0.5f);
            EmoteFigure.draw(d, pose, x + side * gap / 2f, y, tall, yaw, look, alpha * (locked ? 0.88f : 1));
        }
    }

    /** A crew emote's slice: three of them in a circle, seen a little from above – the two in front from the side, the third facing us. */
    private void crowd(Draw d, String id, float t, float x, float y, float tall, boolean locked, float alpha) {
        double from = Duo.circle(id, 3) + 0.35;
        float reach = Duo.reach(id, from, 3);
        EmoteFigure.Look look = locked ? LOCKED_LOOK : PLUS_LOOK;
        for (int role = 2; role >= 0; role--) {
            Emotes.pose(id, t, role, 3, pose);
            pose[Emotes.WEIGHT] = 1;
            pose[Emotes.FACE] = 0;
            pose[Emotes.STEP] = (Float.isNaN(pose[Emotes.STEP]) ? 0 : pose[Emotes.STEP]) * reach;
            float side = role == 0 ? -1 : role == 1 ? 1 : 0;
            // the third stands behind the other two: smaller, higher, his face to us
            float size = role == 2 ? tall * 0.8f : tall * 0.86f;
            float yaw = role == 2 ? 0 : side * ((float) Math.PI / 2 + 0.35f);
            EmoteFigure.draw(d, pose, x + side * (float) from * tall * 0.4f, y + (role == 2 ? -tall * 0.1f : tall * 0.06f), size, yaw, look, alpha * (locked ? 0.88f : 1) * (role == 2 ? 0.92f : 1));
        }
    }

    /** The mark of the emotes for a crew: three heads on the accent coin. */
    static void crewMark(Draw d, float cx, float cy, float s, float alpha) {
        float r = 6.5f * s;
        d.glow(cx, cy, r * 2.2f, Draw.alpha(Theme.accent(), 0.35f * alpha));
        d.circle(cx, cy, r, Draw.alpha(Theme.accent(), alpha));
        d.circle(cx, cy, r - 1.2f * s, Draw.alpha(Draw.mix(Theme.accent(), 0xFFFFFFFF, 0.18f), alpha));
        d.icon("crew", cx - 4.2f * s, cy - 4.2f * s, 8.4f * s, Draw.alpha(0xFF1B0F07, alpha));
    }

    /** The „2” mark of the emotes played by two: a small accent coin with a 2, centred on (cx, cy). */
    static void twoMark(Draw d, float cx, float cy, float s, float alpha) {
        float r = 6.5f * s;
        d.glow(cx, cy, r * 2.2f, Draw.alpha(Theme.accent(), 0.35f * alpha));
        d.circle(cx, cy, r, Draw.alpha(Theme.accent(), alpha));
        d.circle(cx, cy, r - 1.2f * s, Draw.alpha(Draw.mix(Theme.accent(), 0xFFFFFFFF, 0.18f), alpha));
        d.textCentered("2", cx, cy - d.lineHeight(8 * s, Font.BOLD) / 2f, 8 * s, Draw.alpha(0xFF1B0F07, alpha), Font.BOLD);
    }

    private void turn(Ui ui, int to, int by) {
        if (to == page) return;
        page = to;
        lastPage = to;
        turnedAt = ui.time;
        turnedBy = by;
        note = null;
        Hammer.platform().clickSound();
    }

    private static float ease(float t) {
        t = Math.max(0, Math.min(1, t));
        return 1 - (1 - t) * (1 - t) * (1 - t);
    }

    private static float pagerWidth(int pages, float h) {
        float arrow = h - 4;
        return 2 * (arrow + 2) + 12 + pages * 5 + 9 + (pages - 1) * 5;
    }

    /**
     * The page dots on the rim: a pill with an arrow at each end and a dot per page, the page shown a longer glowing
     * one. Returns the page a click picked (an arrow: the one before or after, going round), or -1.
     */
    private int pager(Ui ui, float x, float y, float w, float h, float in) {
        Draw d = ui.d;
        int pages = Emotes.pages();
        d.glow(x + w / 2f, y + h / 2f, w * 0.75f, Draw.alpha(Theme.accent(), 0.12f * in));
        d.shadow(x, y, w, h, 7, Draw.alpha(0xFF000000, 0.5f * in));
        d.panel(x, y, w, h, h / 2f, Draw.alpha(Theme.PANEL_SOLID, 0.97f * in), Draw.alpha(Draw.mix(Theme.LINE_STRONG, Theme.accent(), 0.35f), in));
        int clicked = -1;
        float as = h - 4;
        for (int side = 0; side < 2; side++) {
            float ax = side == 0 ? x + 2 : x + w - 2 - as;
            float ay = y + 2;
            float hv = ui.hoverAnim("emote.arrow" + side, ui.hover(ax, ay, as, as));
            if (hv > 0.01f) {
                d.glow(ax + as / 2f, ay + as / 2f, as * 0.9f, Draw.alpha(Theme.accentLight(), 0.25f * hv * in));
                d.circle(ax + as / 2f, ay + as / 2f, as / 2f, Draw.alpha(Theme.accent(), 0.3f * hv * in));
            }
            d.icon(side == 0 ? "left" : "right", ax + (as - 8) / 2f, ay + (as - 8) / 2f, 8, Draw.alpha(Draw.mix(Theme.MUTED, 0xFFFFFFFF, hv), in));
            if (ui.click(ax, ay, as, as)) clicked = Emotes.turn(page, side == 0 ? -1 : 1);
        }
        float dx = x + 2 + as + 6;
        for (int i = 0; i < pages; i++) {
            float on = ui.anim("emote.dot" + i, i == page ? 1 : 0, 14);
            float dw = 5 + 9 * on;
            float dcy = y + h / 2f;
            if (on > 0.02f) d.glow(dx + dw / 2f, dcy, 5 + 5 * on, Draw.alpha(Theme.accentLight(), 0.4f * on * in));
            boolean hv = i != page && ui.hover(dx - 2, y, dw + 4, h);
            d.rrect(dx, dcy - 2.5f, dw, 5, 2.5f, Draw.alpha(Draw.mix(hv ? Theme.MUTED : Theme.DIM, Theme.accent(), on), in));
            if (i != page && ui.click(dx - 2, y, dw + 4, h)) clicked = i;
            dx += dw + 5;
        }
        return clicked;
    }

    /** The „🔒 Hammer+” mark under a locked emote's figure, centred on cx, its top at y (`s`: its size, 1 = normal). */
    private static void lockMark(Draw d, boolean inPlus, float cx, float y, float s, float alpha) {
        // „Hammer+” on what Hammer+ gives, „Sklep” on what is only bought in the launcher's shop
        String label = inPlus ? "Hammer+" : Hammer.t("plus.shop_badge");
        float text = 6.5f * s;
        float h = 12 * s;
        float w = d.textWidth(label, text, Font.BOLD) + 19 * s;
        float x = cx - w / 2f;
        d.shadow(x, y, w, h, 4 * s, Draw.alpha(0xFF000000, 0.45f * alpha));
        d.panel(x, y, w, h, h / 2f, Draw.alpha(0xFF241A08, 0.94f * alpha), Draw.alpha(PlusBadge.GOLD, 0.6f * alpha));
        d.icon("lock", x + 5 * s, y + 2.5f * s, 7 * s, Draw.alpha(PlusBadge.GOLD, alpha));
        d.textIn(label, x + 14 * s, y, h, text, Draw.alpha(PlusBadge.GOLD_LIGHT, alpha), Font.BOLD);
    }

    /** The line under a locked emote's name: Hammer+ gives it – or it is bought in the launcher's shop. */
    private static String lockText(String id) {
        boolean two = Emotes.duo(id);
        if (Emotes.inPlus(id, Hammer.config())) return Hammer.t(two ? "emotes.duo.locked" : "emotes.locked");
        return Hammer.t(two ? "emotes.duo.shop" : "emotes.shop");
    }

    /** A lock and a gold line of text, centred on cx (under the name of a locked emote). */
    private static void lockLine(Draw d, float cx, float y, String text, float alpha) {
        if (alpha <= 0.01f) return;
        float w = d.textWidth(text, 8, Font.BOLD) + 13;
        float x = cx - w / 2f;
        d.glow(cx, y + 5, w * 0.55f, Draw.alpha(PlusBadge.GOLD, 0.08f * alpha));
        d.icon("lock", x, y + 0.5f, 8, Draw.alpha(PlusBadge.GOLD, alpha));
        d.text(text, x + 13, y, 8, Draw.alpha(PlusBadge.GOLD_LIGHT, alpha), Font.BOLD);
    }

    /** Sparks drifting along the lit slice's rim, from one side to the other, and a few rising off it. */
    private static void embers(Ui ui, float cx, float cy, float r, double centre, float step, int color, float in) {
        Draw d = ui.d;
        for (int j = 0; j < 6; j++) {
            float f = (float) ((ui.time * 0.45 + j / 6.0) % 1.0);
            double a = centre - step / 2 + step * (0.08 + 0.84 * f);
            float lift = (j % 2 == 0 ? 0 : 1) * f * r * 0.05f;
            float k = (float) Math.sin(Math.PI * f);
            float x = cx + (float) Math.cos(a) * (r - 2 + lift);
            float y = cy + (float) Math.sin(a) * (r - 2 + lift);
            d.glow(x, y, 3 + 4 * k, Draw.alpha(color, 0.5f * k * in));
            d.circle(x, y, 0.9f, Draw.alpha(0xFFFFF1DC, 0.8f * k * in));
        }
    }

    /** Two sparks running round the wheel's rim, a long trail behind each – the panel's aura, on a circle. */
    private static void orbit(Ui ui, float cx, float cy, float r, float in) {
        if (!Hammer.animations()) return;
        Draw d = ui.d;
        for (int s = 0; s < 2; s++) {
            double head = ui.time * 0.55 + s * Math.PI;
            for (int k = 0; k < 16; k++) {
                double a = head - k * 0.045;
                float fade = 1 - k / 16f;
                d.glow(cx + (float) Math.cos(a) * r, cy + (float) Math.sin(a) * r, 3.5f + 5 * fade, Draw.alpha(Theme.accentLight(), (s == 0 ? 0.55f : 0.3f) * fade * in));
            }
        }
    }

    /**
     * The wheel's pictures (tools/gen_emote_wheel.py): the ring at two sizes and the eight slice highlights, all drawn
     * in one space scaled from the picture's own pixels, so the lit slice sits exactly on the ring.
     */
    static final class Art {
        static final float INNER;
        private static final int W;
        private static final int H;
        /** Ring sizes, smallest first: {r, u, v}. */
        private static final int[][] RING;
        private static final int SLICE_R;
        private static final int SLICE_W;
        private static final int SLICE_H;
        /** Slice cells: {u, v, w, h, x, y}, x and y from the centre. */
        private static final int[][] CELLS;

        static {
            try (InputStream s = EmotesScreen.class.getResourceAsStream("/assets/hammerclient/emote_wheel.json")) {
                JsonObject o = pl.hammershop.client.core.Json.parse(new InputStreamReader(s, StandardCharsets.UTF_8)).getAsJsonObject();
                INNER = o.get("inner").getAsFloat();
                W = o.get("width").getAsInt();
                H = o.get("height").getAsInt();
                JsonArray ring = o.getAsJsonArray("ring");
                RING = new int[ring.size()][];
                for (int i = 0; i < RING.length; i++) {
                    JsonObject r = ring.get(i).getAsJsonObject();
                    RING[i] = new int[] {r.get("r").getAsInt(), r.get("u").getAsInt(), r.get("v").getAsInt()};
                }
                JsonObject sl = o.getAsJsonObject("slices");
                SLICE_R = sl.get("r").getAsInt();
                SLICE_W = sl.get("width").getAsInt();
                SLICE_H = sl.get("height").getAsInt();
                JsonArray cells = sl.getAsJsonArray("cells");
                CELLS = new int[cells.size()][];
                for (int i = 0; i < CELLS.length; i++) {
                    JsonObject c = cells.get(i).getAsJsonObject();
                    CELLS[i] = new int[] {c.get("u").getAsInt(), c.get("v").getAsInt(), c.get("w").getAsInt(), c.get("h").getAsInt(), c.get("x").getAsInt(), c.get("y").getAsInt()};
                }
            } catch (Exception e) {
                throw new IllegalStateException("emote_wheel.json", e);
            }
        }

        private Art() {
        }

        /** The ring with its centre at (cx, cy), `r` units to its outer edge – from the picture nearest its real size. */
        static void ring(Draw d, float cx, float cy, float r, float alpha) {
            float real = r * d.unit();
            int[] level = RING[RING.length - 1];
            for (int[] l : RING) {
                if (l[0] >= real * 0.8f) {
                    level = l;
                    break;
                }
            }
            int size = level[0] * 2;
            d.push();
            d.translate(cx - r, cy - r);
            d.scale(r / level[0]);
            d.g.image("emote_wheel", 0, 0, size, size, level[1], level[2], size, size, W, H, Draw.alpha(0xFFFFFFFF, alpha));
            d.pop();
        }

        /** Slice k lit in `argb` (k = 0 at the top, then clockwise) on the ring drawn with the same centre and size. */
        static void slice(Draw d, int k, float cx, float cy, float r, int argb) {
            if (k < 0 || k >= CELLS.length || (argb >>> 24) == 0) return;
            int[] c = CELLS[k];
            d.push();
            d.translate(cx - r, cy - r);
            d.scale(r / SLICE_R);
            d.g.image("emote_slices", SLICE_R + c[4], SLICE_R + c[5], c[2], c[3], c[0], c[1], c[2], c[3], SLICE_W, SLICE_H, argb);
            d.pop();
        }
    }
}
