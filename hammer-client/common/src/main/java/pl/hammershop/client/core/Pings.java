package pl.hammershop.client.core;

import com.google.gson.JsonObject;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.feature.PingModule;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;

/**
 * „Pingi”: a key marks the block the player looks at, and friends (Znajomi of Hammer Launcher) on the same server see the
 * mark for a few seconds – „tutaj”, „uwaga”, „idę tam”… A tap is „tutaj”, holding the key opens the wheel
 * ({@link pl.hammershop.client.screens.PingsScreen}).
 *
 * <p><b>What it is not.</b> A ping is a place somebody pointed at with their own crosshair, never a player or a mob: it does not
 * follow anybody and says nothing the one who pinged did not see. Nothing of it goes to the Minecraft server.
 *
 * <p><b>The website never learns the place.</b> It carries the ping to friends' games with the chat ({@link Chats}) and gets a
 * hash of the server, world and dimension ({@link Sprays#place}) and coordinates moved by an amount made from the same
 * words – only a game standing in that very place can put them right ({@link Place}).
 */
public final class Pings {
    /** The website knows them by these names (hammershop-bot src/web/pings.js). */
    public static final List<String> KINDS = List.of("here", "danger", "go", "loot", "defend", "help");
    private static final int[] COLORS = {0xFFFFA24A, 0xFFFF5548, 0xFF4FB4FF, 0xFFFFD84A, 0xFF5FD98C, 0xFFC98CFF};
    private static final String[] ICONS = {"pin", "warning", "flag", "chest", "armor", "bell"};
    /** Colours of friends when every friend has one of their own. */
    private static final int[] PEOPLE = {0xFF4FB4FF, 0xFF5FD98C, 0xFFFFD84A, 0xFFC98CFF, 0xFFFF7FB2, 0xFF5FE0DA, 0xFFFF8F5A, 0xFFB7E05A};
    /** How far a block may be. */
    public static final double REACH = 160;
    /** Friends' marks from farther than this are not worth an arrow (another part of the world). */
    private static final double FAR = 1500;
    public static final int MAX_OWN = 3;
    private static final int MAX_KEPT = 24;
    private static final long HOLD_MS = 260;
    private static final long GAP_MS = 450;
    private static final long OUT_MS = 500;

    /** Where a game stands, as the website may know it: the hash and how far x and z are moved. */
    record Place(String hash, double dx, double dz) {
        static Place of(String words) {
            if (words == null) return null;
            byte[] a = sum("hammer-ping/1|" + words), b = sum("hammer-ping/2|" + words);
            if (a == null || b == null) return null;
            StringBuilder s = new StringBuilder(32);
            for (int i = 0; i < 16; i++) s.append(Character.forDigit(a[i] >> 4 & 15, 16)).append(Character.forDigit(a[i] & 15, 16));
            return new Place(s.toString(), shift(b, 0), shift(b, 8));
        }

        private static double shift(byte[] b, int at) {
            long v = 0;
            for (int i = 0; i < 6; i++) v = v << 8 | b[at + i] & 0xFF;
            return v % 60_000_000 - 30_000_000;
        }

        private static byte[] sum(String s) {
            try {
                return MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8));
            } catch (NoSuchAlgorithmException e) {
                return null; // every Java has it
            }
        }
    }

    /** One mark on this screen. */
    public static final class Mark {
        public final String kind;
        public final String by;
        public final String name;
        public final boolean own;
        public final double x, y, z;
        final String place;
        /** When it appeared here, when it goes. */
        final long born;
        final long until;

        Mark(String kind, String by, String name, boolean own, double x, double y, double z, String place, long born, long until) {
            this.kind = kind;
            this.by = by;
            this.name = name;
            this.own = own;
            this.x = x;
            this.y = y;
            this.z = z;
            this.place = place;
            this.born = born;
            this.until = until;
        }

        public int color() {
            PingModule m = Modules.pings;
            if (own && m != null && m.ownColor()) return m.color();
            if (!own && m != null && m.byPerson()) return PEOPLE[Math.floorMod(by.hashCode(), PEOPLE.length)];
            return colorOf(kind);
        }
    }

    private static final List<Mark> MARKS = new ArrayList<>();
    private static String where = "";
    private static long home;
    private static Place place;
    private static java.lang.ref.WeakReference<Object> level = new java.lang.ref.WeakReference<>(null);
    private static int ticks;
    private static long keyDown;
    private static long sentAt;
    /** The spot looked at when the key went down: the wheel moves the pointer, not the ping. */
    private static double[] aimed;
    private static boolean told;

    private Pings() {
    }

    public static boolean on() {
        return Modules.pings != null && Modules.pings.enabled();
    }

    public static int colorOf(String kind) {
        return COLORS[Math.max(0, KINDS.indexOf(kind))];
    }

    public static String iconOf(String kind) {
        return ICONS[Math.max(0, KINDS.indexOf(kind))];
    }

    /** The marks of this place, the newest last (the HUD, the compass and the minimap). */
    public static List<Mark> marks() {
        if (MARKS.isEmpty() || place == null || !on()) return List.of();
        List<Mark> out = new ArrayList<>(MARKS.size());
        for (Mark m : MARKS) if (m.place.equals(place.hash())) out.add(m);
        return out;
    }

    /** 20 times a second, on the game's thread. */
    public static void tick() {
        Platform p = Hammer.platform();
        if (p == null) return;
        Game g = p.game();
        long now = System.currentTimeMillis();
        if (!on() || !g.inWorld()) {
            MARKS.clear();
            keyDown = 0;
            if (!g.inWorld()) {
                where = "";
                place = null;
            }
            return;
        }
        if (ticks++ % 10 == 0 || place == null) stand(p, g);
        if (!MARKS.isEmpty()) MARKS.removeIf(m -> now >= m.until);
        key(p, g, now);
    }

    private static void stand(Platform p, Game g) {
        Object now = Sprays.world == null ? null : Sprays.world.level();
        if (now != level.get()) {
            MARKS.clear(); // another lobby behind the same address: its marks belong to it
            level = new java.lang.ref.WeakReference<>(now);
        }
        String at = g.worldKey() + "|" + g.dimension() + "|" + g.server();
        long h = p.worldHome();
        if (at.equals(where) && h == home && place != null) return;
        where = at;
        home = h;
        place = Place.of(Sprays.place(h, g.server(), g.dimension()));
    }

    /** A tap pings, holding the key opens the wheel. */
    private static void key(Platform p, Game g, long now) {
        String id = Keys.PING.id;
        boolean may = p.inGameFocus();
        if (p.keyPressed(id) && may && keyDown == 0) {
            keyDown = now;
            aimed = aim(p);
        }
        if (keyDown == 0) return;
        if (!may) keyDown = 0;
        else if (!p.keyDownNow(id)) {
            keyDown = 0;
            ping("here");
        } else if (now - keyDown >= HOLD_MS) {
            keyDown = 0;
            Hammer.open(new pl.hammershop.client.screens.PingsScreen());
        }
    }

    private static double[] aim(Platform p) {
        double[] out = new double[3];
        return p.aimBlock(out, REACH) ? out : null;
    }

    /** Marks the spot looked at when the key went down – for this screen at once, for friends through the website. */
    public static void ping(String kind) {
        Platform p = Hammer.platform();
        double[] at = aimed;
        aimed = null;
        if (p == null || !on() || place == null || !KINDS.contains(kind)) return;
        if (at == null) {
            p.actionBar(Hammer.t("pings.too_far"));
            return;
        }
        long now = System.currentTimeMillis();
        if (now - sentAt < GAP_MS) return;
        sentAt = now;
        add(new Mark(kind, "", "", true, at[0], at[1], at[2], place.hash(), now, now + Modules.pings.lifeMs()));
        if (Modules.pings.sound()) p.softSound(2);
        if (p.game().alone()) return; // one's own world: nobody else is here
        if (!Chats.listening()) {
            tell(p, "pings.no_friends");
            return;
        }
        Chats.ping(kind, place.hash(), at[0] + place.dx(), at[1], at[2] + place.dz(), to -> {
            if (to == 0) tell(p, "pings.nobody");
        });
    }

    /** Why nobody but the player sees it – said once a game, not at every ping. */
    private static void tell(Platform p, String key) {
        if (told) return;
        told = true;
        p.localChat(Hammer.t(key));
    }

    private static void add(Mark m) {
        // another ping on the very same spot takes its place
        MARKS.removeIf(o -> o.own == m.own && o.by.equals(m.by) && sq(o.x - m.x) + sq(o.y - m.y) + sq(o.z - m.z) < 4);
        if (m.own) {
            int mine = 0;
            for (int i = MARKS.size() - 1; i >= 0; i--) if (MARKS.get(i).own && ++mine >= MAX_OWN) MARKS.remove(i);
        } else MARKS.removeIf(o -> !o.own && o.by.equals(m.by) && o.kind.equals(m.kind)); // (the newest „idę tam” counts)
        while (MARKS.size() >= MAX_KEPT) MARKS.remove(0);
        MARKS.add(m);
    }

    /** A friend's ping from the website. On the game's thread; nothing in it is trusted. */
    static void accept(JsonObject o) {
        Platform p = Hammer.platform();
        if (p == null || place == null || !on() || !Modules.pings.friends()) return;
        String by = Chats.str(o, "by", 32), kind = Chats.str(o, "kind", 12);
        if (!place.hash().equals(Chats.str(o, "place", 32)) || !KINDS.contains(kind) || by.equals(Chats.me()) || Chats.blocked(by)) return;
        double x = real(o, "x") - place.dx(), y = real(o, "y"), z = real(o, "z") - place.dz();
        if (!(Math.abs(x) <= 30_000_000 && Math.abs(z) <= 30_000_000 && Math.abs(y) <= 5000)) return;
        Game g = p.game();
        double far = Math.sqrt(sq(x - g.x()) + sq(y - g.y()) + sq(z - g.z()));
        if (far > FAR || !here(g, by, far)) return;
        long now = System.currentTimeMillis(), ago = Math.max(0, Math.min(60_000, Chats.num(o, "ago")));
        long left = Modules.pings.lifeMs() - ago;
        if (left < 1000) return;
        String name = Chats.nameOf(by);
        add(new Mark(kind, by, name, false, x, y, z, place.hash(), now, now + left));
        if (Modules.pings.sound()) p.softSound(2);
    }

    /**
     * The friend stands on this very server: behind one address a network has many, and a ping from another lobby would hang
     * in the air here. The Tab list says who is – unless the server paints its own list (then the player is not in it either).
     */
    private static boolean here(Game g, String by, double far) {
        List<String> tab = g.onlinePlayers();
        return tab.contains(by) || g.nearbyPlayers(256).contains(by) || !tab.contains(g.playerUuid()) && far < 400;
    }

    private static double real(JsonObject o, String key) {
        try {
            return o.has(key) && o.get(key).isJsonPrimitive() ? o.get(key).getAsDouble() : Double.NaN;
        } catch (NumberFormatException e) {
            return Double.NaN;
        }
    }

    private static double sq(double v) {
        return v * v;
    }

    // ───────────── on the screen ─────────────

    /**
     * Where a place lands on a screen of w × h: {x, y, 1} on it, or {x, y, 0} at its edge, in the direction one has to turn –
     * also for what is behind the camera. `margin` keeps the arrow off the very edge.
     */
    static float[] spot(double px, double py, double pz, double camX, double camY, double camZ, float yaw, float pitch, double fov, float w, float h, float margin) {
        float[] s = Waypoints.project(px, py, pz, camX, camY, camZ, yaw, pitch, fov, w, h);
        if (s != null && s[0] >= margin && s[0] <= w - margin && s[1] >= margin && s[1] <= h - margin) return new float[] {s[0], s[1], 1};
        double vx, vy;
        if (s != null) {
            vx = s[0] - w / 2.0;
            vy = s[1] - h / 2.0;
        } else {
            // behind: the side one has to turn to; straight behind, down
            double y = Math.toRadians(yaw), p = Math.toRadians(pitch);
            double dx = px - camX, dy = py - camY, dz = pz - camZ;
            vx = dx * -Math.cos(y) + dz * -Math.sin(y);
            vy = -(dx * -Math.sin(y) * Math.sin(p) + dy * Math.cos(p) + dz * Math.cos(y) * Math.sin(p));
            double flat = Math.hypot(dx, dz);
            if (Math.abs(vx) < flat * 0.15) vy = Math.max(Math.abs(vy), flat);
            else vy *= 0.4;
        }
        double len = Math.hypot(vx, vy);
        if (len < 1e-6) {
            vx = 0;
            vy = 1;
        }
        double kx = Math.abs(vx) < 1e-9 ? Double.MAX_VALUE : (w / 2.0 - margin) / Math.abs(vx);
        double ky = Math.abs(vy) < 1e-9 ? Double.MAX_VALUE : (h / 2.0 - margin) / Math.abs(vy);
        double k = Math.min(kx, ky);
        return new float[] {(float) (w / 2.0 + vx * k), (float) (h / 2.0 + vy * k), 0};
    }

    /** Draws the marks (HUD pass, GUI pixels). */
    public static void render(Draw d, Game g) {
        List<Mark> list = marks();
        if (list.isEmpty()) return;
        PingModule m = Modules.pings;
        long now = System.currentTimeMillis();
        float w = d.g.width(), h = d.g.height();
        double fov = Hammer.lastFov();
        boolean calm = !Hammer.animations();
        // the names first and the marks over them, the nearest last: a name never hides somebody's mark
        List<Mark> order = new ArrayList<>(list);
        order.sort(java.util.Comparator.comparingDouble(o -> -(sq(o.x - g.x()) + sq(o.y - g.y()) + sq(o.z - g.z()))));
        for (int pass = 0; pass < 2; pass++) for (Mark o : order) {
            float age = (now - o.born) / 1000f;
            float out = Math.min(1f, Math.max(0f, (o.until - now) / (float) OUT_MS));
            float in = calm ? 1f : Math.min(1f, age / 0.22f);
            float a = out * Math.min(1f, in * 1.4f);
            if (a <= 0.01f) continue;
            float[] s = spot(o.x, o.y, o.z, g.cameraX(), g.cameraY(), g.cameraZ(), g.cameraYaw(), g.cameraPitch(), fov, w, h, 22 * m.size());
            if (s[2] < 0.5f) {
                if (pass == 1 && m.arrows()) edge(d, o, s, w, h, m.size(), a);
                continue;
            }
            if (pass == 0) {
                if (!calm) ring(d, o, g, fov, w, h, age, a);
                name(d, o, s[0], s[1], m, a, Math.sqrt(sq(o.x - g.x()) + sq(o.y - g.y()) + sq(o.z - g.z())));
            } else pin(d, o, s[0], s[1], m, in, age, a, calm);
        }
    }

    /** Under the spot: what it is, who and how far. */
    private static void name(Draw d, Mark o, float x, float y, PingModule m, float a, double far) {
        String label = label(o, m.distance() ? Waypoints.distanceText(far) : "");
        if (label.isEmpty()) return;
        d.push();
        d.translate(x, y);
        d.scale(m.size());
        float tw = d.textWidth(label, 6.5f, Font.BOLD);
        d.rrect(-tw / 2f - 4, 4.5f, tw + 8, 11, 3.5f, Draw.alpha(0xFF0E0B09, 0.66f * a));
        d.textCentered(label, 0, 6.4f, 6.5f, Draw.alpha(0xFFFFFFFF, a), Font.BOLD);
        d.pop();
    }

    /** The mark itself: a dot on the spot, a stem, the disc with the kind's picture. */
    private static void pin(Draw d, Mark o, float x, float y, PingModule m, float in, float age, float a, boolean calm) {
        int c = o.color();
        // it drops into place, a little too far, and settles
        float drop = (1 - in) * (1 - in) * 16f, pop = 1 + (calm ? 0 : 0.18f * (float) Math.sin(Math.PI * Math.min(1f, age / 0.4f)));
        d.push();
        d.translate(x, y);
        d.scale(m.size());
        d.glow(0, 0, 9, Draw.alpha(c, 0.35f * a));
        d.circle(0, 0, 2.4f, Draw.alpha(0xFF000000, 0.6f * a));
        d.circle(0, 0, 1.7f, Draw.alpha(c, a));
        float top = -17 - drop;
        d.fill(-0.5f, top + 7, 1, -top - 8.5f, Draw.alpha(c, 0.8f * a));
        float r = 8 * pop;
        d.glow(0, top, r * 1.9f, Draw.alpha(c, 0.28f * a));
        d.circle(0, top, r + 1f, Draw.alpha(c, a));
        d.circle(0, top, r - 0.4f, Draw.alpha(0xFF14100D, 0.94f * a));
        d.icon(iconOf(o.kind), -r * 0.62f, top - r * 0.62f, r * 1.24f, Draw.alpha(Draw.mix(c, 0xFFFFFFFF, 0.35f), a));
        d.pop();
    }

    /** „Uwaga!  Bartek  24 m” – a plain „tutaj” goes without its name. */
    static String label(Mark o, String far) {
        StringBuilder s = new StringBuilder();
        if (!o.kind.equals("here")) s.append(Lang.t("pings.kind." + o.kind));
        String who = o.own ? "" : Hammer.streamer() != null ? Lang.t("pings.friend") : o.name;
        if (!who.isEmpty()) s.append(s.length() > 0 ? "  " : "").append(who);
        if (!far.isEmpty()) s.append(s.length() > 0 ? "  " : "").append(far);
        return s.toString();
    }

    /** Off the screen: the disc at its edge with an arrow that says where to turn. */
    private static void edge(Draw d, Mark o, float[] s, float w, float h, float size, float a) {
        int c = o.color();
        float dx = s[0] - w / 2f, dy = s[1] - h / 2f;
        boolean flat = Math.abs(dx) / w >= Math.abs(dy) / h;
        String arrow = flat ? dx > 0 ? "right" : "left" : dy > 0 ? "down" : "up";
        d.push();
        d.translate(s[0], s[1]);
        d.scale(size * 0.86f);
        d.glow(0, 0, 14, Draw.alpha(c, 0.3f * a));
        d.circle(0, 0, 8, Draw.alpha(c, a));
        d.circle(0, 0, 6.8f, Draw.alpha(0xFF14100D, 0.94f * a));
        d.icon(iconOf(o.kind), -4.6f, -4.6f, 9.2f, Draw.alpha(Draw.mix(c, 0xFFFFFFFF, 0.35f), a));
        float ax = flat ? Math.signum(dx) * 13f : 0, ay = flat ? 0 : Math.signum(dy) * 13f;
        d.icon(arrow, ax - 6.5f, ay - 6.5f, 13, Draw.alpha(0xFF000000, 0.45f * a));
        d.icon(arrow, ax - 5.5f, ay - 5.5f, 11, Draw.alpha(c, a));
        d.pop();
    }

    /** A ring that opens on the ground round the spot, lying as the ground lies – then a still one, breathing. */
    private static void ring(Draw d, Mark o, Game g, double fov, float w, float h, float age, float a) {
        double far = Math.sqrt(sq(o.x - g.cameraX()) + sq(o.y - g.cameraY()) + sq(o.z - g.cameraZ()));
        if (far > 48 || far < 1.2) return;
        float open = Math.min(1f, age / 0.7f);
        ringDots(d, o, g, fov, w, h, 0.35 + 1.5 * (1 - Math.pow(1 - open, 3)), a * (1 - open));
        ringDots(d, o, g, fov, w, h, 0.55 + 0.06 * Math.sin(age * 4), a * 0.75f);
    }

    private static final int DOTS = 20;

    private static void ringDots(Draw d, Mark o, Game g, double fov, float w, float h, double r, float a) {
        if (a <= 0.02f) return;
        int c = Draw.alpha(o.color(), a);
        for (int i = 0; i < DOTS; i++) {
            double t = 2 * Math.PI * i / DOTS;
            float[] s = Waypoints.project(o.x + Math.cos(t) * r, o.y + 0.04, o.z + Math.sin(t) * r, g.cameraX(), g.cameraY(), g.cameraZ(), g.cameraYaw(), g.cameraPitch(), fov, w, h);
            if (s != null && s[0] > 0 && s[0] < w && s[1] > 0 && s[1] < h) d.circle(s[0], s[1], 1.1f, c);
        }
    }

    /** The tests start clean. */
    static void clear() {
        MARKS.clear();
        where = "";
        place = null;
        keyDown = 0;
        sentAt = 0;
        aimed = null;
        told = false;
        ticks = 0;
    }
}
