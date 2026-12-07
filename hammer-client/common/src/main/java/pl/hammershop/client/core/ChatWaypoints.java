package pl.hammershop.client.core;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Waypoints through the chat: coordinates somebody writes ("x: 120 y: 64 z: -340", "120 64 -340") or shares with
 * the Hammer button ("[Waypoint] Baza: 120, 64, -340") can be clicked to become one of your waypoints; and the
 * message that shares one of yours.
 */
public final class ChatWaypoints {
    /** The command a click runs; the client handles it itself, the server never sees it. */
    public static final String COMMAND = "hammerwp";
    public static final String TAG = "[Waypoint]";
    /** World height in the game versions we support. */
    private static final int MIN_Y = -64;
    private static final int MAX_Y = 320;
    private static final int MAX_XZ = 30_000_000;
    private static final int MAX_NAME = 32;

    private static final Pattern SHARED = Pattern.compile(
        "\\[Waypoint\\] ([^:\\n]{1,32}): (-?\\d{1,8}), (-?\\d{1,3}), (-?\\d{1,8})(?: \\((Nether|End)\\))?");
    private static final Pattern XYZ = Pattern.compile(
        "(?i)(?<![\\p{L}\\d])x\\s*[:=]?\\s*(-?\\d{1,8})[\\s,;]+y\\s*[:=]?\\s*(-?\\d{1,3})[\\s,;]+z\\s*[:=]?\\s*(-?\\d{1,8})(?!\\d)");
    private static final Pattern THREE = Pattern.compile(
        "(?<![\\p{L}\\d.\\-])(-?\\d{1,8})(?:\\s*[,;/]\\s*|\\s+)(-?\\d{1,3})(?:\\s*[,;/]\\s*|\\s+)(-?\\d{1,8})(?!\\d|\\.\\d|\\p{L}|%)");

    /** Coordinates found at plain[start, end): the place and, for a shared waypoint, its name and dimension (else null). */
    public record Found(int start, int end, int x, int y, int z, String name, String dim) {
        /** The command a click on it runs (without the slash): "hammerwp x y z dimension name". */
        public String command() {
            return COMMAND + " " + x + " " + y + " " + z + " " + (dim == null ? "-" : dim) + (name == null ? "" : " " + name);
        }
    }

    private ChatWaypoints() {
    }

    /** Every set of coordinates in a chat message, left to right, not overlapping. */
    public static List<Found> find(String plain) {
        List<Found> out = new ArrayList<>();
        if (plain == null || plain.isEmpty()) return out;
        Matcher m = SHARED.matcher(plain);
        while (m.find()) {
            String dim = m.group(5) == null ? "minecraft:overworld" : m.group(5).equals("Nether") ? "minecraft:the_nether" : "minecraft:the_end";
            add(out, m.start(), m.end(), m.group(2), m.group(3), m.group(4), m.group(1).trim(), dim, false);
        }
        m = XYZ.matcher(plain);
        while (m.find()) add(out, m.start(), m.end(), m.group(1), m.group(2), m.group(3), null, null, false);
        m = THREE.matcher(plain);
        while (m.find()) add(out, m.start(), m.end(), m.group(1), m.group(2), m.group(3), null, null, true);
        out.sort((a, b) -> Integer.compare(a.start, b.start));
        return out;
    }

    private static void add(List<Found> out, int start, int end, String sx, String sy, String sz, String name, String dim, boolean loose) {
        for (Found f : out) if (start < f.end && end > f.start) return; // already part of a better match
        int x;
        int y;
        int z;
        try {
            x = Integer.parseInt(sx);
            y = Integer.parseInt(sy);
            z = Integer.parseInt(sz);
        } catch (NumberFormatException e) {
            return;
        }
        if (y < MIN_Y || y > MAX_Y || Math.abs(x) > MAX_XZ || Math.abs(z) > MAX_XZ) return;
        // three small numbers in a sentence ("1 2 3") are rarely a place
        if (loose && Math.abs(x) < 10 && Math.abs(y) < 10 && Math.abs(z) < 10) return;
        out.add(new Found(start, end, x, y, z, name, dim));
    }

    /** The chat message that shares a waypoint, readable by anyone, clickable for players with Hammer Client. */
    public static String share(Waypoints.Point p) {
        String name = cleanName(p.name);
        if (name.isEmpty()) name = "Punkt";
        String dim = p.dim == null ? "" : p.dim.equals("minecraft:the_nether") ? " (Nether)" : p.dim.equals("minecraft:the_end") ? " (End)" : "";
        return TAG + " " + name + ": " + p.x + ", " + p.y + ", " + p.z + dim;
    }

    /** A name that fits the shared message: no colons or line breaks, at most 32 characters. */
    public static String cleanName(String name) {
        if (name == null) return "";
        String s = name.replaceAll("[:\\n\\r\\u00a7]", " ").replaceAll("\\s+", " ").trim();
        return s.length() > MAX_NAME ? s.substring(0, MAX_NAME).trim() : s;
    }

    /** The parts of a {@link Found#command()}: {x, y, z, dimension or "-", name or ""}; null when it is not one. */
    public static String[] parse(String command) {
        if (command == null) return null;
        String c = command.startsWith("/") ? command.substring(1) : command;
        if (!c.startsWith(COMMAND + " ")) return null;
        String[] p = c.substring(COMMAND.length() + 1).split(" ", 5);
        if (p.length < 4) return null;
        try {
            Integer.parseInt(p[0]);
            Integer.parseInt(p[1]);
            Integer.parseInt(p[2]);
        } catch (NumberFormatException e) {
            return null;
        }
        return new String[] {p[0], p[1], p[2], p[3], p.length > 4 ? cleanName(p[4]) : ""};
    }
}
