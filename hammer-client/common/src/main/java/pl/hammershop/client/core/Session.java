package pl.hammershop.client.core;

import java.util.ArrayList;
import java.util.List;

/**
 * „Podsumowanie sesji”: what you did since you joined this world or server – time, the way you walked and flew, blocks
 * placed and broken, deaths, items picked up and mobs beaten. Counted on your side only, from what the game shows you
 * anyway; nothing is sent anywhere.
 */
public final class Session {
    /** Leaving and coming back within this time (a server's lobby hop, a quick reconnect) continues the session. */
    static final long REJOIN_MS = 120_000;
    /** More than this in one tick is a teleport (/tp, a portal, respawn), not a way you went. */
    static final double TELEPORT = 12.0;

    private String world = "";
    private long playedMs;
    private long joinedAt;
    private long leftAt;
    private boolean inWorld;
    private double walked;
    private double flown;
    private int placed;
    private int broken;
    private int deaths;
    private int picked;
    private int kills;
    private double lx;
    private double ly;
    private double lz;
    private boolean hasPos;

    /** The player is in a world (called every tick there): a new session starts in another world or after a long break. */
    public void tick(String worldKey, double x, double y, double z, boolean flying, long now) {
        if (!inWorld) {
            if (!worldKey.equals(world) || now - leftAt > REJOIN_MS) reset(worldKey);
            inWorld = true;
            joinedAt = now;
            hasPos = false;
        }
        if (hasPos) {
            double dx = x - lx, dy = y - ly, dz = z - lz;
            double flat = Math.sqrt(dx * dx + dz * dz);
            double all = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (all < TELEPORT) {
                if (flying) flown += all;
                else if (flat > 0.003) walked += flat; // standing still wobbles a little; falling is no walking
            }
        }
        lx = x;
        ly = y;
        lz = z;
        hasPos = true;
    }

    /** Out of the world (menu, disconnect): the clock stops. */
    public void left(long now) {
        if (!inWorld) return;
        inWorld = false;
        playedMs += Math.max(0, now - joinedAt);
        leftAt = now;
        hasPos = false;
    }

    private void reset(String worldKey) {
        world = worldKey;
        playedMs = 0;
        walked = flown = 0;
        placed = broken = deaths = picked = kills = 0;
    }

    public void placed() {
        if (inWorld) placed++;
    }

    public void broke() {
        if (inWorld) broken++;
    }

    public void died() {
        if (inWorld) deaths++;
    }

    public void killed() {
        if (inWorld) kills++;
    }

    public void picked(int items) {
        if (inWorld && items > 0) picked += Math.min(items, 6400);
    }

    public String world() {
        return world;
    }

    public long playedMs(long now) {
        return playedMs + (inWorld ? Math.max(0, now - joinedAt) : 0);
    }

    public double walked() {
        return walked;
    }

    public double flown() {
        return flown;
    }

    public int placedBlocks() {
        return placed;
    }

    public int brokenBlocks() {
        return broken;
    }

    public int deaths() {
        return deaths;
    }

    public int pickedUp() {
        return picked;
    }

    public int kills() {
        return kills;
    }

    /** There is something to show: a few seconds played at least. */
    public boolean worthShowing(long now) {
        return !world.isEmpty() && playedMs(now) >= 5_000;
    }

    /** 87 → "87 m", 3412 → "3,41 km". */
    public static String distance(double blocks) {
        return blocks >= 1000 ? Fmt.num(blocks / 1000.0, 2) + " km" : Math.round(blocks) + " m";
    }

    /** 45 s → "45 s", 12 min 5 s → "12 min", 1 h 3 min → "1 h 3 min". */
    public static String duration(long ms) {
        long s = Math.max(0, ms) / 1000;
        if (s < 60) return s + " s";
        long m = s / 60;
        if (m < 60) return m + " min";
        return m / 60 + " h " + m % 60 + " min";
    }

    /** The world's name as the card shows it ("sp:Mój świat" → "Mój świat"). */
    public static String worldName(String worldKey) {
        return worldKey.startsWith("sp:") ? worldKey.substring(3) : worldKey;
    }

    /** The card's tiles: {icon, value, label key} in the order they are shown. */
    public List<String[]> tiles(long now) {
        List<String[]> out = new ArrayList<>();
        out.add(new String[] {"session", duration(playedMs(now)), "summary.time"});
        out.add(new String[] {"speed", distance(walked), "summary.walked"});
        out.add(new String[] {"wind", distance(flown), "summary.flown"});
        out.add(new String[] {"blocks", String.valueOf(placed), "summary.placed"});
        out.add(new String[] {"cube", String.valueOf(broken), "summary.broken"});
        out.add(new String[] {"inventory", String.valueOf(picked), "summary.picked"});
        out.add(new String[] {"attack", String.valueOf(kills), "summary.kills"});
        out.add(new String[] {"skull", String.valueOf(deaths), "summary.deaths"});
        return out;
    }
}
