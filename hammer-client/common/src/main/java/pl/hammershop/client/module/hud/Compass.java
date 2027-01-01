package pl.hammershop.client.module.hud;

import pl.hammershop.client.core.Lang;
import pl.hammershop.client.core.Waypoints;
import pl.hammershop.client.module.HudCanvas;
import pl.hammershop.client.module.HudModule;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;
import pl.hammershop.client.ui.Draw;

import java.util.ArrayList;
import java.util.List;

/**
 * Direction HUD („Pasek kompasu”): a strip that slides as you turn, with N / E / S / W and degree ticks – and, sliding
 * along with it, a marker for each of your waypoints and for the place you last died. A marker that is behind you
 * waits at the edge of the strip on the side to turn to.
 */
public final class Compass extends HudModule {
    private final Setting.Slider width = slider("width", 140, 80, 260, 10, "");
    private final Setting.Bool degrees = bool("degrees", true);
    private final Setting.Bool waypoints = bool("compass_waypoints", true);
    private final Setting.Bool death = bool("compass_death", true);
    private final Setting.Bool facing = bool("compass_facing", true);
    private final Setting.Color marks = color("text_color", 0xFFFFFFFF, true);
    private final Setting.Color accent = color("label_color", 0xFFFF9F43, true);
    private final Setting.Bool background = bool("background", true);
    private final Setting.Color backgroundColor = color("background_color", 0x70000000, false);

    /** Degrees of the horizon the strip shows. */
    public static final float VISIBLE = 120f;
    /** A marker this close to the middle (degrees) is the one you are facing: its name and distance are shown. */
    static final float FACING = 7f;
    static final int MAX_MARKERS = 12;

    /** A marker on the strip: where it is, what it is. */
    public record Marker(float x, int color, boolean death, boolean behind, String name, double distance, float side) {
    }

    public Compass() {
        super("compass", "compass", false, Anchor.TOP_CENTER);
    }

    /** The strip slides along with the view. */
    @Override
    public boolean lively() {
        return true;
    }

    /** Compass bearing of Minecraft's yaw: 0 = north, 90 = east (yaw 0 looks south). */
    public static float bearing(float yaw) {
        return ((yaw + 180f) % 360f + 360f) % 360f;
    }

    /** Compass bearing from a place to another one (dx to the east, dz to the south): 0 = north, 90 = east. */
    public static float bearingTo(double dx, double dz) {
        if (dx == 0 && dz == 0) return 0f;
        return (float) ((Math.toDegrees(Math.atan2(dx, -dz)) + 360.0) % 360.0);
    }

    /** How far to the side of where you look a bearing is: −180 … 180, negative = to the left. */
    public static float side(float target, float heading) {
        return ((target - heading) % 360f + 540f) % 360f - 180f;
    }

    /** Where on a strip `w` wide something `side` degrees off lands; past the visible part it stays at that edge. */
    public static float onStrip(float side, float w) {
        float x = w / 2f + side * (w / VISIBLE);
        return Math.max(6f, Math.min(w - 6f, x));
    }

    /** The markers for this moment (waypoints of this world and dimension, the nearest first when there are many). */
    public List<Marker> markers(pl.hammershop.client.api.Game g, float w, boolean editor) {
        List<Marker> out = new ArrayList<>();
        float heading = bearing(g.yaw());
        if (Modules.pings != null && Modules.pings.maps()) {
            for (pl.hammershop.client.core.Pings.Mark m : pl.hammershop.client.core.Pings.marks()) {
                if (out.size() >= MAX_MARKERS) break;
                float side = side(bearingTo(m.x - g.x(), m.z - g.z()), heading);
                double dx = m.x - g.x(), dy = m.y - g.y(), dz = m.z - g.z();
                out.add(new Marker(onStrip(side, w), m.color(), false, Math.abs(side) > VISIBLE / 2f, pl.hammershop.client.Hammer.streamer() != null ? "" : m.name, Math.sqrt(dx * dx + dy * dy + dz * dz), side));
            }
        }
        if (!waypoints.on() && !death.on()) return out;
        String dim = g.dimension();
        List<Waypoints.Point> near = new ArrayList<>();
        for (Waypoints.Point p : Waypoints.of(g.worldKey())) {
            if (!p.visible || !p.dim.equals(dim)) continue;
            if (p.death ? !death.on() || Modules.deathPoint == null || !Modules.deathPoint.enabled() : !waypoints.on()) continue;
            near.add(p);
        }
        near.sort((a, b) -> Double.compare(Waypoints.distance(g, a), Waypoints.distance(g, b)));
        for (Waypoints.Point p : near) {
            if (out.size() >= MAX_MARKERS) break;
            float side = side(bearingTo(p.x + 0.5 - g.x(), p.z + 0.5 - g.z()), heading);
            out.add(new Marker(onStrip(side, w), p.color | 0xFF000000, p.death, Math.abs(side) > VISIBLE / 2f, p.name, Waypoints.distance(g, p), side));
        }
        if (out.isEmpty() && editor) {
            out.add(new Marker(onStrip(-28, w), 0xFF5CA8FF, false, false, Lang.t("compass.sample"), 240, -28));
            out.add(new Marker(onStrip(3, w), 0xFFFF6B6B, true, false, Lang.t("waypoint.death"), 86, 3));
        }
        return out;
    }

    @Override
    protected void draw(HudCanvas c) {
        float w = width.value();
        float strip = degrees.on() ? 26 : 18;
        List<Marker> markers = markers(c.game, w, c.editor);
        Marker faced = null;
        if (facing.on()) for (Marker m : markers) if (Math.abs(m.side()) <= FACING && (faced == null || Math.abs(m.side()) < Math.abs(faced.side()))) faced = m;
        float h = strip + (markers.isEmpty() ? 0 : 8) + (faced != null ? 10 : 0);
        float bearing = bearing(c.game.yaw());
        if (background.on()) c.plate(0, -0.5f, w, h + 1, backgroundColor.get(), 1f);
        float pxPerDeg = w / VISIBLE;
        String[] names = {Lang.t("compass.n"), "NE", Lang.t("compass.e"), "SE", Lang.t("compass.s"), "SW", Lang.t("compass.w"), "NW"};
        int tick = marks.argb();
        int main = c.glass() && !accent.changed() ? pl.hammershop.client.ui.Theme.accentLight() : accent.argb();
        for (int deg = 0; deg < 360; deg += 15) {
            float diff = ((deg - bearing + 540f) % 360f) - 180f;
            float x = w / 2f + diff * pxPerDeg;
            if (x < 4 || x > w - 4) continue;
            float edge = Math.min(1f, Math.min(x - 4, w - 4 - x) / 14f);
            if (deg % 45 == 0) {
                String n = names[deg / 45];
                boolean cardinal = deg % 90 == 0;
                c.text(n, x - c.textWidth(n) / 2f, 4, Draw.alpha(cardinal ? main : tick, edge), true);
            } else c.d.fill(x - 0.5f, 6, 1, 5, Draw.alpha(tick, edge * 0.6f));
        }
        c.d.fill(w / 2f - 0.5f, strip - 3, 1, 3, main);
        if (degrees.on()) {
            String d = Math.round(bearing) % 360 + "°";
            c.text(d, w / 2f - c.textWidth(d) / 2f, 15, tick, true);
        }
        if (!markers.isEmpty()) {
            float my = strip + 2.5f;
            c.d.fill(4, strip - 0.5f, w - 8, 0.5f, Draw.alpha(tick, 0.18f));
            // the far ones first, so the nearest is drawn on top
            for (int i = markers.size() - 1; i >= 0; i--) {
                Marker m = markers.get(i);
                float a = m.behind() ? 0.5f : 1f;
                if (m.death()) {
                    c.d.circle(m.x(), my, 3.6f, Draw.alpha(0xFF2A0808, 0.85f * a));
                    c.d.icon("skull", m.x() - 2.75f, my - 2.75f, 5.5f, Draw.alpha(0xFFFF6B6B, a));
                } else {
                    c.d.circle(m.x(), my, 3.1f, Draw.alpha(0xFF000000, 0.55f * a));
                    c.d.circle(m.x(), my, 2.3f, Draw.alpha(m.color(), a));
                    c.d.circle(m.x(), my, 0.8f, Draw.alpha(0xFFFFFFFF, 0.9f * a));
                }
            }
            if (faced != null) {
                String label = (faced.name().isEmpty() ? "" : faced.name() + "  ") + Waypoints.distanceText(faced.distance());
                c.text(label, w / 2f - c.textWidth(label) / 2f, strip + 8, faced.death() ? 0xFFFF8A8A : tick, true);
            }
        }
        c.size(w, h);
    }
}
