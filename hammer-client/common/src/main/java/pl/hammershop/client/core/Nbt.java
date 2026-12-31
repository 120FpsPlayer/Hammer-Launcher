package pl.hammershop.client.core;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * Minecraft's NBT files, read into plain Java: compounds are maps, lists are lists, the three kinds of number arrays stay arrays.
 * Our own small reader and writer – building plans come from anywhere, so nothing in them is trusted: depth, sizes and the whole
 * file have limits, and what does not fit ends in an {@link IOException}.
 */
public final class Nbt {
    private static final int DEPTH = 64;
    private static final int MAX_ARRAY = 48 * 1024 * 1024;
    /** What an unpacked file may be: a small file can blow up to gigabytes. */
    private static final long MAX_BYTES = 256L * 1024 * 1024;

    private Nbt() {
    }

    /** The root compound of a file (packed with gzip or not). */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> read(byte[] file) throws IOException {
        InputStream in = new ByteArrayInputStream(file);
        if (file.length > 2 && (file[0] & 0xFF) == 0x1F && (file[1] & 0xFF) == 0x8B) in = new GZIPInputStream(in, 1 << 16);
        try (DataInputStream d = new DataInputStream(new Limited(in))) {
            int type = d.readUnsignedByte();
            if (type != 10) throw new IOException("not an NBT compound");
            d.readUTF();
            return (Map<String, Object>) value(d, type, 0);
        }
    }

    private static Object value(DataInputStream d, int type, int depth) throws IOException {
        if (depth > DEPTH) throw new IOException("too deep");
        switch (type) {
            case 1:
                return d.readByte();
            case 2:
                return d.readShort();
            case 3:
                return d.readInt();
            case 4:
                return d.readLong();
            case 5:
                return d.readFloat();
            case 6:
                return d.readDouble();
            case 7: {
                byte[] a = new byte[size(d, 1)];
                d.readFully(a);
                return a;
            }
            case 8:
                return d.readUTF();
            case 9: {
                int kind = d.readUnsignedByte(), n = d.readInt();
                if (n < 0 || n > MAX_ARRAY / 4 || n > 0 && kind == 0) throw new IOException("a list of " + n);
                List<Object> out = new ArrayList<>(Math.min(n, 4096));
                for (int i = 0; i < n; i++) out.add(value(d, kind, depth + 1));
                return out;
            }
            case 10: {
                Map<String, Object> out = new LinkedHashMap<>();
                for (int kind = d.readUnsignedByte(); kind != 0; kind = d.readUnsignedByte()) {
                    String name = d.readUTF();
                    out.put(name, value(d, kind, depth + 1));
                }
                return out;
            }
            case 11: {
                int[] a = new int[size(d, 4)];
                for (int i = 0; i < a.length; i++) a[i] = d.readInt();
                return a;
            }
            case 12: {
                long[] a = new long[size(d, 8)];
                for (int i = 0; i < a.length; i++) a[i] = d.readLong();
                return a;
            }
            default:
                throw new IOException("an unknown kind of value: " + type);
        }
    }

    private static int size(DataInputStream d, int each) throws IOException {
        int n = d.readInt();
        if (n < 0 || (long) n * each > MAX_ARRAY) throw new IOException("an array of " + n);
        return n;
    }

    /** Counts what comes out of the packed file. */
    private static final class Limited extends java.io.FilterInputStream {
        private long left = MAX_BYTES;

        Limited(InputStream in) {
            super(in);
        }

        private void took(long n) throws IOException {
            if (n > 0 && (left -= n) < 0) throw new IOException("too big");
        }

        @Override
        public int read() throws IOException {
            int b = in.read();
            if (b >= 0) took(1);
            return b;
        }

        @Override
        public int read(byte[] b, int off, int len) throws IOException {
            int n = in.read(b, off, len);
            took(n);
            return n;
        }
    }

    // ───────────── typed looks into a compound ─────────────

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object o) {
        return o instanceof Map ? (Map<String, Object>) o : null;
    }

    static List<?> list(Object o) {
        return o instanceof List ? (List<?>) o : List.of();
    }

    static int number(Object o, int fallback) {
        return o instanceof Number n ? n.intValue() : fallback;
    }

    // ───────────── writing ─────────────

    /** The compound as a gzipped file with the root's name. Values: Byte, Short, Integer, Long, Float, Double, String, byte[], int[], long[], Map, List. */
    public static byte[] write(String name, Map<String, Object> root) throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (DataOutputStream d = new DataOutputStream(new GZIPOutputStream(bytes))) {
            d.writeByte(10);
            d.writeUTF(name);
            put(d, root);
        }
        return bytes.toByteArray();
    }

    private static int kind(Object o) throws IOException {
        if (o instanceof Byte) return 1;
        if (o instanceof Short) return 2;
        if (o instanceof Integer) return 3;
        if (o instanceof Long) return 4;
        if (o instanceof Float) return 5;
        if (o instanceof Double) return 6;
        if (o instanceof byte[]) return 7;
        if (o instanceof String) return 8;
        if (o instanceof List) return 9;
        if (o instanceof Map) return 10;
        if (o instanceof int[]) return 11;
        if (o instanceof long[]) return 12;
        throw new IOException("no NBT for " + o);
    }

    private static void put(DataOutputStream d, Object o) throws IOException {
        switch (kind(o)) {
            case 1 -> d.writeByte((Byte) o);
            case 2 -> d.writeShort((Short) o);
            case 3 -> d.writeInt((Integer) o);
            case 4 -> d.writeLong((Long) o);
            case 5 -> d.writeFloat((Float) o);
            case 6 -> d.writeDouble((Double) o);
            case 7 -> {
                d.writeInt(((byte[]) o).length);
                d.write((byte[]) o);
            }
            case 8 -> d.writeUTF((String) o);
            case 9 -> {
                List<?> l = (List<?>) o;
                d.writeByte(l.isEmpty() ? 0 : kind(l.get(0)));
                d.writeInt(l.size());
                for (Object e : l) put(d, e);
            }
            case 10 -> {
                for (Map.Entry<?, ?> e : ((Map<?, ?>) o).entrySet()) {
                    d.writeByte(kind(e.getValue()));
                    d.writeUTF((String) e.getKey());
                    put(d, e.getValue());
                }
                d.writeByte(0);
            }
            case 11 -> {
                d.writeInt(((int[]) o).length);
                for (int v : (int[]) o) d.writeInt(v);
            }
            default -> {
                d.writeInt(((long[]) o).length);
                for (long v : (long[]) o) d.writeLong(v);
            }
        }
    }
}
