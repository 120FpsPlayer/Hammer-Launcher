package pl.hammershop.client.screens;

import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Game;
import pl.hammershop.client.core.WorldMap;
import pl.hammershop.client.core.Waypoints;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.ui.Draw;
import pl.hammershop.client.ui.Font;
import pl.hammershop.client.ui.Glass;
import pl.hammershop.client.ui.Theme;
import pl.hammershop.client.ui.Ui;
import pl.hammershop.client.ui.UiScreen;

/**
 * The world map (M): the land you have seen from above, north up. Drag to move, the mouse wheel zooms around the
 * pointer, a right click puts a waypoint there, „Do mnie” brings you back to the middle.
 */
public class WorldMapScreen extends UiScreen {
    private static final float MAX_ZOOM = 8f;
    /** At most about this many tiles on screen, so the reused textures always cover the view. */
    private static final int MAX_TILES = 80;
    private static final int POINT_COLOR = 0xFF5CA8FF;

    /** The world column in the middle of the map, and UI units per block. */
    private double cx = Double.NaN;
    private double cz;
    private float zoom = 2f;
    private boolean dragging;
    private float lastX;
    private float lastY;
    private long frame;
    private String message;
    private float messageAt;

    @Override
    public boolean blursWorld() {
        return false;
    }

    @Override
    public void closed() {
        WorldMap.flush();
    }

    @Override
    public boolean hidesHud() {
        return true;
    }

    @Override
    public void render(Ui ui) {
        Draw d = ui.d;
        Game g = Hammer.game();
        frame++;
        WorldMap.budget();
        if (!g.inWorld()) {
            Hammer.back(this);
            return;
        }
        if (Double.isNaN(cx)) center(g);
        float in = ui.enter(0f, 0.25f);
        if (Glass.on()) {
            Backdrop.dim(ui, 0.62f * in);
            Glass.panel(d, 5, 5, ui.w - 10, ui.h - 10, 13, in);
        } else d.fill(0, 0, ui.w, ui.h, Draw.alpha(0xFF0B0907, 0.94f * in));

        float m = 12;
        float top = 50;
        float mx = m;
        float my = top;
        float mw = ui.w - 2 * m;
        float mh = ui.h - top - 30;

        // header
        d.rrect(m, 12, 28, 28, 9, Draw.alpha(Theme.accent(), 0.16f));
        d.icon("map", m + 7.5f, 19.5f, 13, Theme.accent());
        d.text(Hammer.t("worldmap.title"), m + 38, 11, 13.5f, Theme.TEXT, Font.BOLD);
        String world = g.worldKey();
        String where = world.startsWith("sp:") ? world.substring(3) : Hammer.streamerServer() ? Hammer.t("streamer.hidden") : world;
        d.text(d.ellipsis(Hammer.t("worldmap.sub", where, Waypoints.dimensionName(g.dimension())), mw - 300, 8, Font.MEDIUM), m + 38, 28, 8, Theme.DIM, Font.MEDIUM);
        float bx = ui.w - m - 24;
        if (ui.iconButton("wm.close", "close", bx, 14, 24, Hammer.t("menu.back"))) {
            Hammer.back(this);
            return;
        }
        bx -= 30;
        if (ui.iconButton("wm.in", "plus", bx, 14, 24, Hammer.t("worldmap.zoom_in"))) zoomAt(zoom * 1.5f, mx + mw / 2f, my + mh / 2f, mx, my, mw, mh);
        bx -= 30;
        if (ui.iconButton("wm.out", "", bx, 14, 24, Hammer.t("worldmap.zoom_out"))) zoomAt(zoom / 1.5f, mx + mw / 2f, my + mh / 2f, mx, my, mw, mh);
        d.rrect(bx + 7, 14 + 11.1f, 10, 1.8f, 0.9f, Theme.MUTED);
        float cw = 110;
        if (ui.button("wm.me", Hammer.t("worldmap.center"), "target", bx - cw - 8, 14, cw, 24, Ui.Style.SECONDARY)) center(g);

        // the map
        d.panel(mx - 1, my - 1, mw + 2, mh + 2, 10, 0xFF15110D, Theme.LINE);
        if (Glass.on()) d.rrect(mx, my, mw, mh, Glass.round(10), 0x99120A16); // the land is drawn on dark glass, or its colours would drown
        boolean over = ui.hover(mx, my, mw, mh);
        input(ui, over, mx, my, mw, mh);
        d.clip(mx, my, mw, mh);
        boolean any = tiles(d, mx, my, mw, mh);
        var module = Modules.worldMap;
        if (module != null && module.grid() && zoom >= 3f) grid(d, mx, my, mw, mh);
        if (module == null || module.waypoints()) waypoints(ui, g, mx, my, mw, mh);
        player(d, g, mx, my, mw, mh);
        d.unclip();
        if (!any) d.textCentered(Hammer.t("worldmap.empty"), mx + mw / 2f, my + mh / 2f - 4, 9, Theme.DIM, Font.MEDIUM);

        // footer: the block under the pointer, the hint
        float fy = ui.h - 22;
        if (over && !Hammer.streamerCoords()) {
            int wx = (int) Math.floor(worldX(ui.mx, mx, mw));
            int wz = (int) Math.floor(worldZ(ui.my, my, mh));
            int h = WorldMap.heightAt(wx, wz);
            String at = "X " + wx + "   Z " + wz + (h == Integer.MIN_VALUE ? "" : "   Y " + h);
            d.text(at, m + 2, fy, 8.5f, Theme.TEXT, Font.BOLD);
        }
        d.textRight(Hammer.t("worldmap.hint"), ui.w - m - 2, fy, 8, Theme.DIM, Font.MEDIUM);
        if (message != null && ui.time - messageAt < 2.5f) {
            float a = Math.min(1f, (2.5f - (ui.time - messageAt)) * 2f);
            float tw = d.textWidth(message, 8.5f, Font.BOLD) + 24;
            d.rrect(ui.w / 2f - tw / 2f, my + 10, tw, 22, 8, Draw.alpha(0xE0201610, a));
            d.textCentered(message, ui.w / 2f, my + 16, 8.5f, Draw.alpha(0xFFFFE3A8, a), Font.BOLD);
        }
    }

    private void center(Game g) {
        cx = g.x();
        cz = g.z();
    }

    private double worldX(float x, float mx, float mw) {
        return cx + (x - (mx + mw / 2f)) / zoom;
    }

    private double worldZ(float y, float my, float mh) {
        return cz + (y - (my + mh / 2f)) / zoom;
    }

    private float minZoom(float mw, float mh) {
        float tile = WorldMap.TILE;
        return Math.max(0.25f, (float) Math.sqrt(mw * mh / (MAX_TILES * tile * tile)) * 1.4f);
    }

    /** Zooms to `z`, keeping the block under (px, py) where it is. */
    private void zoomAt(float z, float px, float py, float mx, float my, float mw, float mh) {
        float nz = Math.max(minZoom(mw, mh), Math.min(MAX_ZOOM, z));
        double wx = worldX(px, mx, mw);
        double wz = worldZ(py, my, mh);
        zoom = nz;
        cx = wx - (px - (mx + mw / 2f)) / zoom;
        cz = wz - (py - (my + mh / 2f)) / zoom;
    }

    private void input(Ui ui, boolean over, float mx, float my, float mw, float mh) {
        if (zoom < minZoom(mw, mh)) zoom = minZoom(mw, mh);
        if (over && ui.pressed) {
            dragging = true;
            lastX = ui.mx;
            lastY = ui.my;
        }
        if (dragging) {
            if (!ui.down) dragging = false;
            else {
                cx -= (ui.mx - lastX) / zoom;
                cz -= (ui.my - lastY) / zoom;
                lastX = ui.mx;
                lastY = ui.my;
            }
        }
        if (over && ui.scroll != 0) {
            zoomAt(zoom * (float) Math.pow(1.25, ui.scroll), ui.mx, ui.my, mx, my, mw, mh);
            ui.scroll = 0;
        }
        if (over && ui.rightPressed) addPoint(ui, (int) Math.floor(worldX(ui.mx, mx, mw)), (int) Math.floor(worldZ(ui.my, my, mh)));
    }

    /** A right click: a waypoint on that spot (at the ground height when the map knows it). */
    private void addPoint(Ui ui, int x, int z) {
        Game g = Hammer.game();
        String world = g.worldKey();
        int n = Waypoints.of(world).size() + 1;
        Waypoints.Point p = new Waypoints.Point();
        p.name = Hammer.t("worldmap.point", n);
        p.x = x;
        p.z = z;
        int h = WorldMap.heightAt(x, z);
        p.y = h == Integer.MIN_VALUE ? (int) Math.floor(g.y()) : h + 1;
        p.dim = g.dimension();
        p.color = POINT_COLOR;
        Hammer.platform().clickSound();
        message = Waypoints.add(world, p) ? Hammer.t("worldmap.added", p.name) : Hammer.t("worldmap.full", Waypoints.LIMIT);
        messageAt = ui.time;
    }

    /** The tiles on screen, in whole real pixels so they meet without gaps. True when any of them shows land. */
    private boolean tiles(Draw d, float mx, float my, float mw, float mh) {
        int tile = WorldMap.TILE;
        double left = worldX(mx, mx, mw);
        double topZ = worldZ(my, my, mh);
        double right = worldX(mx + mw, mx, mw);
        double bottom = worldZ(my + mh, my, mh);
        int tx0 = (int) Math.floor(left / tile);
        int tx1 = (int) Math.floor(right / tile);
        int tz0 = (int) Math.floor(topZ / tile);
        int tz1 = (int) Math.floor(bottom / tile);
        boolean any = false;
        float k = zoom * d.unit(); // real pixels per block
        float[] o = d.pushRealPixels(mx, my); // from here on one unit is one real pixel
        for (int tz = tz0; tz <= tz1; tz++) {
            for (int tx = tx0; tx <= tx1; tx++) {
                WorldMap.Tile t = WorldMap.tile(tx, tz, false);
                if (t == null || !t.known()) continue;
                any = true;
                String tex = WorldMap.texture(Hammer.platform(), t, frame);
                if (tex == null) continue;
                int x0 = Math.round(o[0] + (float) ((tx * (double) tile - left) * k));
                int x1 = Math.round(o[0] + (float) (((tx + 1) * (double) tile - left) * k));
                int y0 = Math.round(o[1] + (float) ((tz * (double) tile - topZ) * k));
                int y1 = Math.round(o[1] + (float) (((tz + 1) * (double) tile - topZ) * k));
                d.g.image(tex, x0, y0, x1 - x0, y1 - y0, 0, 0, tile, tile, tile, tile, 0xFFFFFFFF);
            }
        }
        d.pop();
        return any;
    }

    /** Chunk lines when zoomed in far enough to see single blocks. */
    private void grid(Draw d, float mx, float my, float mw, float mh) {
        double left = worldX(mx, mx, mw);
        double topZ = worldZ(my, my, mh);
        for (double x = Math.ceil(left / 16) * 16; x < left + mw / zoom; x += 16) {
            d.fill(mx + (float) ((x - left) * zoom), my, 0.5f, mh, 0x30FFFFFF);
        }
        for (double z = Math.ceil(topZ / 16) * 16; z < topZ + mh / zoom; z += 16) {
            d.fill(mx, my + (float) ((z - topZ) * zoom), mw, 0.5f, 0x30FFFFFF);
        }
    }

    private void waypoints(Ui ui, Game g, float mx, float my, float mw, float mh) {
        Draw d = ui.d;
        String dim = g.dimension();
        double left = worldX(mx, mx, mw);
        double topZ = worldZ(my, my, mh);
        for (Waypoints.Point p : Waypoints.of(g.worldKey())) {
            if (!p.visible || (p.dim != null && !p.dim.isEmpty() && !p.dim.equals(dim))) continue;
            float x = mx + (float) ((p.x + 0.5 - left) * zoom);
            float y = my + (float) ((p.z + 0.5 - topZ) * zoom);
            if (x < mx - 40 || x > mx + mw + 40 || y < my - 20 || y > my + mh + 20) continue;
            boolean hot = ui.hover(x - 6, y - 6, 12, 12);
            d.glow(x, y, hot ? 12 : 9, Draw.alpha(p.color, 0.35f));
            d.circle(x, y, 4.5f, 0xE0000000);
            d.circle(x, y, 3.5f, p.color | 0xFF000000);
            if (zoom >= 1f || hot) {
                float tw = d.textWidth(p.name, 7.5f, Font.BOLD);
                d.rrect(x - tw / 2f - 4, y - 17, tw + 8, 11, 4, 0xB0000000);
                d.textCentered(p.name, x, y - 15.5f, 7.5f, 0xFFFFFFFF, Font.BOLD);
            }
        }
    }

    /** You: a white dot with a pointer where you look. */
    private void player(Draw d, Game g, float mx, float my, float mw, float mh) {
        double left = worldX(mx, mx, mw);
        double topZ = worldZ(my, my, mh);
        float x = mx + (float) ((g.x() - left) * zoom);
        float y = my + (float) ((g.z() - topZ) * zoom);
        double a = Math.toRadians(g.yaw());
        float fx = (float) -Math.sin(a);
        float fy = (float) Math.cos(a);
        d.glow(x, y, 14, Draw.alpha(Theme.accent(), 0.45f));
        for (int i = 1; i <= 3; i++) d.circle(x + fx * (4 + i * 2.2f), y + fy * (4 + i * 2.2f), 2.1f - i * 0.35f, 0xFFFFFFFF);
        d.circle(x, y, 5, 0xFF151515);
        d.circle(x, y, 4, 0xFFFFFFFF);
        d.circle(x, y, 2.2f, Theme.accent());
    }
}
