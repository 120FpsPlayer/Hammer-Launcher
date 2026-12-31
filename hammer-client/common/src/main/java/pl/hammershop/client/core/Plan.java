package pl.hammershop.client.core;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * A building as a plan: which block stands where, nothing else (no chests' contents, no entities). Read from the files builders
 * share – Litematica's .litematic, WorldEdit's .schem (Sponge 2 and 3) and the game's own structure .nbt – and written as .schem.
 * Blocks are named as commands name them: „minecraft:oak_stairs[facing=east,half=bottom]”.
 */
public final class Plan {
    /** Bigger ones are for WorldEdit, not for somebody who sets every block by hand. */
    public static final int MAX_CELLS = 12_000_000;
    public static final int MAX_SIDE = 1024;
    public static final String AIR = "minecraft:air";

    public final String name;
    public final int w, h, l;
    /** What `cells` means; 0 is air. */
    public final String[] palette;
    /** x + z·w + y·w·l → a place in the palette. */
    public final char[] cells;
    /** How many blocks there are to set. */
    public final int blocks;

    public Plan(String name, int w, int h, int l, String[] palette, char[] cells) {
        this.name = name;
        this.w = w;
        this.h = h;
        this.l = l;
        this.palette = palette;
        this.cells = cells;
        int n = 0;
        for (char c : cells) if (c != 0) n++;
        blocks = n;
    }

    public int at(int x, int y, int z) {
        return x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= l ? 0 : cells[x + z * w + y * w * l];
    }

    /** What cannot be read, in the player's words (a key of the language file). */
    public static final class Unreadable extends IOException {
        public final String key;

        Unreadable(String key, String why) {
            super(why);
            this.key = key;
        }
    }

    // ───────────── reading ─────────────

    public static Plan read(String file, byte[] bytes) throws IOException {
        String lower = file.toLowerCase(Locale.ROOT);
        String name = file.replaceFirst("(?i)\\.(litematic|schem|nbt|schematic)$", "");
        Map<String, Object> root;
        try {
            root = Nbt.read(bytes);
        } catch (IOException | RuntimeException e) {
            throw new Unreadable("plans.error.broken", String.valueOf(e.getMessage()));
        }
        try {
            if (root.get("Regions") != null) return litematic(name, root);
            Map<String, Object> inner = Nbt.map(root.get("Schematic"));
            if (inner != null) root = inner;
            if (root.get("BlockData") instanceof byte[] || Nbt.map(root.get("Blocks")) != null) return sponge(name, root);
            if (root.get("blocks") instanceof List) return structure(name, root);
            if (root.get("Blocks") instanceof byte[] || lower.endsWith(".schematic")) throw new Unreadable("plans.error.old", "numbers of blocks from before 1.13");
        } catch (Unreadable e) {
            throw e;
        } catch (RuntimeException e) {
            throw new Unreadable("plans.error.broken", String.valueOf(e.getMessage()));
        }
        throw new Unreadable("plans.error.broken", "no plan in it");
    }

    private static void size(long w, long h, long l) throws Unreadable {
        if (w < 1 || h < 1 || l < 1) throw new Unreadable("plans.error.broken", w + " × " + h + " × " + l);
        if (w > MAX_SIDE || h > MAX_SIDE || l > MAX_SIDE || w * h * l > MAX_CELLS) throw new Unreadable("plans.error.big", w + " × " + h + " × " + l);
    }

    /** Names → places in one palette; everything that is air is 0. */
    private static final class Names {
        final List<String> list = new ArrayList<>(List.of(AIR));
        final Map<String, Integer> at = new LinkedHashMap<>();

        int of(String state) throws Unreadable {
            if (nothing(state)) return 0;
            Integer have = at.get(state);
            if (have != null) return have;
            if (list.size() > 60_000) throw new Unreadable("plans.error.big", "too many kinds of blocks");
            at.put(state, list.size());
            list.add(state);
            return list.size() - 1;
        }
    }

    static boolean nothing(String state) {
        String s = state.startsWith("minecraft:") ? state.substring(10) : state;
        return s.equals("air") || s.equals("cave_air") || s.equals("void_air") || s.equals("structure_void");
    }

    /** {Name, Properties} → „minecraft:oak_log[axis=y]”. */
    private static String state(Object o) {
        Map<String, Object> m = Nbt.map(o);
        if (m == null || !(m.get("Name") instanceof String name)) return AIR;
        Map<String, Object> props = Nbt.map(m.get("Properties"));
        if (props == null || props.isEmpty()) return name;
        StringBuilder s = new StringBuilder(name).append('[');
        for (Map.Entry<String, Object> e : props.entrySet()) s.append(s.charAt(s.length() - 1) == '[' ? "" : ",").append(e.getKey()).append('=').append(e.getValue());
        return s.append(']').toString();
    }

    private static Plan litematic(String name, Map<String, Object> root) throws IOException {
        Map<String, Object> regions = Nbt.map(root.get("Regions"));
        if (regions == null || regions.isEmpty()) throw new Unreadable("plans.error.broken", "no regions");
        int[] low = {Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MAX_VALUE}, high = {Integer.MIN_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE};
        List<int[]> boxes = new ArrayList<>();
        for (Object o : regions.values()) {
            Map<String, Object> r = Nbt.map(o), p = r == null ? null : Nbt.map(r.get("Position")), s = r == null ? null : Nbt.map(r.get("Size"));
            if (p == null || s == null) throw new Unreadable("plans.error.broken", "a region without a size");
            int[] box = new int[6];
            String[] axes = {"x", "y", "z"};
            for (int i = 0; i < 3; i++) {
                int at = Nbt.number(p.get(axes[i]), 0), len = Nbt.number(s.get(axes[i]), 0); // (a size may point backwards)
                if (Math.abs((long) at) > 100_000 || Math.abs((long) len) > MAX_SIDE) throw new Unreadable("plans.error.big", at + " / " + len);
                box[i] = len < 0 ? at + len + 1 : at;
                box[i + 3] = Math.abs(len);
                low[i] = Math.min(low[i], box[i]);
                high[i] = Math.max(high[i], box[i] + box[i + 3]);
            }
            boxes.add(box);
        }
        int w = high[0] - low[0], h = high[1] - low[1], l = high[2] - low[2];
        size(w, h, l);
        char[] cells = new char[w * h * l];
        Names names = new Names();
        int n = 0;
        for (Object o : regions.values()) {
            int[] b = boxes.get(n++);
            Map<String, Object> r = Nbt.map(o);
            List<?> palette = Nbt.list(r.get("BlockStatePalette"));
            if (!(r.get("BlockStates") instanceof long[] packed) || palette.isEmpty()) throw new Unreadable("plans.error.broken", "a region without blocks");
            int[] to = new int[palette.size()];
            for (int i = 0; i < to.length; i++) to[i] = names.of(state(palette.get(i)));
            int bits = Math.max(2, 32 - Integer.numberOfLeadingZeros(to.length - 1));
            long mask = (1L << bits) - 1, count = (long) b[3] * b[4] * b[5];
            if (packed.length * 64L < count * bits) throw new Unreadable("plans.error.broken", "too few blocks");
            long at = 0;
            for (int y = 0; y < b[4]; y++) for (int z = 0; z < b[5]; z++) for (int x = 0; x < b[3]; x++, at += bits) {
                int i = (int) (at >> 6), shift = (int) (at & 63);
                long v = packed[i] >>> shift;
                if (shift + bits > 64) v |= packed[i + 1] << (64 - shift);
                int k = (int) (v & mask);
                if (k >= to.length || to[k] == 0) continue;
                cells[x + b[0] - low[0] + (z + b[2] - low[2]) * w + (y + b[1] - low[1]) * w * l] = (char) to[k];
            }
        }
        Map<String, Object> meta = Nbt.map(root.get("Metadata"));
        String said = meta != null && meta.get("Name") instanceof String s ? s.trim() : "";
        return new Plan(said.isEmpty() || said.equalsIgnoreCase("unnamed") ? name : said, w, h, l, names.list.toArray(new String[0]), cells);
    }

    private static Plan sponge(String name, Map<String, Object> root) throws IOException {
        int w = Nbt.number(root.get("Width"), 0) & 0xFFFF, h = Nbt.number(root.get("Height"), 0) & 0xFFFF, l = Nbt.number(root.get("Length"), 0) & 0xFFFF;
        size(w, h, l);
        Map<String, Object> three = Nbt.map(root.get("Blocks")); // version 3 keeps both in a compound of their own
        Map<String, Object> palette = Nbt.map(three != null ? three.get("Palette") : root.get("Palette"));
        if (palette == null || !((three != null ? three.get("Data") : root.get("BlockData")) instanceof byte[] data)) throw new Unreadable("plans.error.broken", "no blocks");
        Names names = new Names();
        Map<Integer, Integer> to = new LinkedHashMap<>();
        for (Map.Entry<String, Object> e : palette.entrySet()) to.put(Nbt.number(e.getValue(), -1), names.of(e.getKey()));
        int most = 0;
        for (int k : to.keySet()) most = Math.max(most, k);
        if (most > 1 << 20) throw new Unreadable("plans.error.broken", "a palette of " + most);
        int[] map = new int[most + 1];
        for (Map.Entry<Integer, Integer> e : to.entrySet()) if (e.getKey() >= 0) map[e.getKey()] = e.getValue();
        char[] cells = new char[w * h * l];
        int at = 0;
        for (int i = 0; i < cells.length; i++) {
            int v = 0;
            for (int shift = 0; ; shift += 7) {
                if (at >= data.length || shift > 28) throw new Unreadable("plans.error.broken", "too few blocks");
                byte b = data[at++];
                v |= (b & 0x7F) << shift;
                if (b >= 0) break;
            }
            if (v >= 0 && v < map.length) cells[i] = (char) map[v];
        }
        return new Plan(name, w, h, l, names.list.toArray(new String[0]), cells);
    }

    private static Plan structure(String name, Map<String, Object> root) throws IOException {
        List<?> size = Nbt.list(root.get("size")), palette = Nbt.list(root.get("palette"));
        if (palette.isEmpty()) for (Object first : Nbt.list(root.get("palettes"))) {
            palette = Nbt.list(first);
            break;
        }
        if (size.size() != 3 || palette.isEmpty()) throw new Unreadable("plans.error.broken", "no size");
        int w = Nbt.number(size.get(0), 0), h = Nbt.number(size.get(1), 0), l = Nbt.number(size.get(2), 0);
        size(w, h, l);
        Names names = new Names();
        int[] to = new int[palette.size()];
        for (int i = 0; i < to.length; i++) to[i] = names.of(state(palette.get(i)));
        char[] cells = new char[w * h * l];
        for (Object o : Nbt.list(root.get("blocks"))) {
            Map<String, Object> b = Nbt.map(o);
            List<?> pos = b == null ? List.of() : Nbt.list(b.get("pos"));
            if (pos.size() != 3) continue;
            int x = Nbt.number(pos.get(0), -1), y = Nbt.number(pos.get(1), -1), z = Nbt.number(pos.get(2), -1), k = Nbt.number(b.get("state"), -1);
            if (x >= 0 && y >= 0 && z >= 0 && x < w && y < h && z < l && k >= 0 && k < to.length) cells[x + z * w + y * w * l] = (char) to[k];
        }
        return new Plan(name, w, h, l, names.list.toArray(new String[0]), cells);
    }

    // ───────────── writing ─────────────

    /** The plan as a .schem file (Sponge 2 – WorldEdit, Litematica and we read it). */
    public byte[] schem(int dataVersion) throws IOException {
        ByteArrayOutputStream data = new ByteArrayOutputStream(cells.length + 64);
        for (char c : cells) {
            int v = c;
            while (v > 0x7F) {
                data.write(v & 0x7F | 0x80);
                v >>>= 7;
            }
            data.write(v);
        }
        Map<String, Object> names = new LinkedHashMap<>();
        for (int i = 0; i < palette.length; i++) names.put(palette[i], i);
        Map<String, Object> root = new LinkedHashMap<>();
        root.put("Version", 2);
        root.put("DataVersion", dataVersion);
        root.put("Width", (short) w);
        root.put("Height", (short) h);
        root.put("Length", (short) l);
        root.put("Offset", new int[3]);
        root.put("PaletteMax", palette.length);
        root.put("Palette", names);
        root.put("BlockData", data.toByteArray());
        return Nbt.write("Schematic", root);
    }

    // ───────────── turning ─────────────

    /**
     * The same building mirrored (left ↔ right, along x) and then turned `quarters` times clockwise as seen from above. Only where
     * the blocks stand – which way each of them faces is the game's to say ({@link Plans.World#turn}).
     */
    public Plan turned(int quarters, boolean mirrored) {
        int q = Math.floorMod(quarters, 4);
        if (q == 0 && !mirrored) return this;
        int nw = (q & 1) == 0 ? w : l, nl = (q & 1) == 0 ? l : w;
        char[] out = new char[cells.length];
        for (int y = 0, i = 0; y < h; y++) for (int z = 0; z < l; z++) for (int x = 0; x < w; x++, i++) {
            int mx = mirrored ? w - 1 - x : x, nx, nz;
            switch (q) {
                case 1 -> {
                    nx = l - 1 - z;
                    nz = mx;
                }
                case 2 -> {
                    nx = w - 1 - mx;
                    nz = l - 1 - z;
                }
                case 3 -> {
                    nx = z;
                    nz = w - 1 - mx;
                }
                default -> {
                    nx = mx;
                    nz = z;
                }
            }
            out[nx + nz * nw + y * nw * nl] = cells[i];
        }
        return new Plan(name, nw, h, nl, palette, out);
    }

    /** How many of each palette entry there are. */
    public int[] counts() {
        int[] n = new int[palette.length];
        for (char c : cells) n[c]++;
        n[0] = 0;
        return n;
    }

    @Override
    public String toString() {
        return name + " " + w + " × " + h + " × " + l + " " + blocks + " " + Arrays.toString(palette);
    }
}
