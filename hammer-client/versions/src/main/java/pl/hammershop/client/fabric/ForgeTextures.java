package pl.hammershop.client.fabric;

import com.google.gson.JsonObject;
import net.minecraft.resources.Identifier;
//#if MC >= 1.21.11
import net.minecraft.client.renderer.rendertype.RenderType;
//#else
import net.minecraft.client.renderer.RenderType;
//#endif
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.core.CapeDesign;
import pl.hammershop.client.core.Cosmetics;
import pl.hammershop.client.core.ForgeColor;
import pl.hammershop.client.core.ForgeSpecks;
import pl.hammershop.client.core.Json;
import pl.hammershop.client.core.Log;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The textures of reforged things („Przekuwanie”): the thing's own picture in the player's colour ({@link ForgeColor}) and
 * the white soft mask its glow is drawn with. A picture is read and coloured on a thread of its own and handed to the
 * graphics card a frame at a time – until it is there the thing is drawn as it was made. Kept per thing, picture and
 * colour, so two players with the same choice share one; what nobody has worn for a while makes room.
 */
final class ForgeTextures {
    /** One picture: every frame of a moving one, and the ways the game draws with it (made once each). */
    static final class Made {
        final Identifier[] frames;
        private final String[] names;
        /** Ticks per frame (20 a second), and what draws it. */
        final int frameTime;
        final RenderType[] types;
        final int pixels;
        long used;

        private Made(String[] names, int frameTime, int pixels) {
            this.names = names;
            this.frameTime = frameTime;
            this.pixels = pixels;
            frames = new Identifier[names.length];
            for (int i = 0; i < names.length; i++) frames[i] = Identifier.fromNamespaceAndPath("hammerclient", "textures/" + names[i] + ".png");
            types = new RenderType[names.length * Cosmetics.DRAWS];
        }

        //#if MC >= 26.3
        private RenderType[] glints;

        /** The same with an enchantment's glint over it. */
        RenderType glint(int frame) {
            if (glints == null) glints = new RenderType[frames.length];
            return glints[frame] != null ? glints[frame] : (glints[frame] = net.minecraft.client.renderer.rendertype.RenderTypes.itemCutoutGlint(frames[frame]));
        }
        //#endif

        int frameAt(long millis) {
            return frames.length == 1 ? 0 : (int) (millis / (50L * frameTime) % frames.length);
        }
    }

    /** What the other thread brought back: the frames' pixels. */
    private record Ready(String key, int[][] frames, int w, int h, int frameTime) {
    }

    private static final Map<String, Made> MADE = new HashMap<>();
    /** On their way (or not to be had): not asked for again. */
    private static final Map<String, Boolean> ASKED = new HashMap<>();
    private static final ConcurrentLinkedQueue<Ready> READY = new ConcurrentLinkedQueue<>();
    /** At most this many pixels are kept (64 MB); a crowd of reforged players beyond that is drawn as things were made. */
    private static final int MOST = 16 << 20;
    private static final long KEEP_MS = 30_000;
    private static int pixels, number;
    private static ExecutorService worker;
    // the picture being handed over, a frame at a time
    private static Ready now;
    private static String[] names;
    private static int done;

    private ForgeTextures() {
    }

    /** Every tick: hands at most a few frames over, and lets go of what nobody wears any more. */
    static void tick() {
        for (int n = 0; n < 3; n++) {
            if (now == null) {
                now = READY.poll();
                if (now == null) break;
                names = new String[now.frames.length];
                done = 0;
            }
            names[done] = "forge/made/" + number++;
            if (!FabricPlatform.INSTANCE.setImage(names[done], now.frames[done], now.w, now.h)) {
                now = null; // it stays in ASKED: not tried again
                continue;
            }
            if (++done < now.frames.length) continue;
            Made m = new Made(names, now.frameTime, now.w * now.h * now.frames.length);
            m.used = System.currentTimeMillis();
            pixels += m.pixels;
            MADE.put(now.key, m);
            now = null;
        }
        if (pixels > MOST * 3 / 4) {
            long before = System.currentTimeMillis() - KEEP_MS;
            MADE.entrySet().removeIf(e -> {
                if (e.getValue().used > before) return false;
                for (String name : e.getValue().names) FabricPlatform.dropImage(name);
                pixels -= e.getValue().pixels;
                ASKED.remove(e.getKey());
                return true;
            });
        }
    }

    private static Made get(String key, java.util.concurrent.Callable<Ready> make) {
        Made m = MADE.get(key);
        if (m != null) {
            m.used = System.currentTimeMillis();
            return m;
        }
        if (pixels > MOST || ASKED.putIfAbsent(key, true) != null) return null;
        if (worker == null) {
            worker = Executors.newSingleThreadExecutor(r -> {
                Thread t = new Thread(r, "Hammer Client – przekute rzeczy");
                t.setDaemon(true);
                t.setPriority(Thread.MIN_PRIORITY);
                return t;
            });
        }
        worker.execute(() -> {
            try {
                Ready r = make.call();
                if (r != null) READY.add(r);
            } catch (Exception | LinkageError e) {
                Log.warn("Nie udało się przekuć " + key, e);
            }
        });
        return null;
    }

    private static Platform.Raw raw(String path) {
        return FabricPlatform.INSTANCE.textures().file("hammerclient:textures/" + path + ".png");
    }

    /** A cosmetic in this colour, or null while it is not ready. */
    static Made cosmetic(Cosmetics.Item item, int color) {
        return get(item.slot + '/' + item.file + '/' + Integer.toHexString(color), () -> {
            List<int[]> frames = new ArrayList<>();
            int w = 0, h = 0;
            for (int f = 0; f < item.frames; f++) {
                String path = item.texture(f);
                Platform.Raw r = raw(path.substring("textures/".length(), path.length() - 4));
                if (r == null || f > 0 && (r.w() != w || r.h() != h)) break;
                w = r.w();
                h = r.h();
                frames.add(ForgeColor.apply(r.argb(), color));
            }
            // (all of them or none: the frames are counted by the cosmetic itself)
            return frames.size() < item.frames ? null : new Ready(item.slot + '/' + item.file + '/' + Integer.toHexString(color), frames.toArray(new int[0][]), w, h, 1);
        });
    }

    /** The mask of a cosmetic's glow (white; drawn in the glow's colour), or null while it is not ready. */
    static Made glow(Cosmetics.Item item) {
        String key = "glow/" + item.slot + '/' + item.file;
        return get(key, () -> {
            String path = item.texture(0);
            Platform.Raw r = raw(path.substring("textures/".length(), path.length() - 4));
            if (r == null) return null;
            List<float[]> quads = new ArrayList<>();
            for (Cosmetics.Part p : item.parts) quads.add(p.quads);
            return new Ready(key, new int[][] {ForgeSpecks.mask(r.argb(), r.w(), r.h(), quads)}, r.w(), r.h(), 1);
        });
    }

    /**
     * A cape in this colour, or null while it is not ready (also for a cape with a picture of the player's own – those are
     * not reforged). A moving cape is a strip of its frames.
     */
    static Made cape(String id, int color) {
        if (id == null || id.startsWith("item/") || id.equals("custom")) return null;
        String key = "cape/" + id + '/' + Integer.toHexString(color);
        return get(key, () -> {
            if (id.startsWith(CapeDesign.PREFIX)) {
                CapeDesign.Design d = CapeDesign.parse(id.substring(CapeDesign.PREFIX.length()));
                if (d == null) return null;
                Platform.Raw r = GameTextures.decode(new java.io.ByteArrayInputStream(CapeDesign.png(d)));
                return r == null ? null : new Ready(key, new int[][] {ForgeColor.apply(r.argb(), color)}, r.w(), r.h(), 1);
            }
            Platform.Raw r = raw("capes/" + id);
            if (r == null) return null;
            int h = r.w() / 2, n = r.h() / h;
            return new Ready(key, cut(ForgeColor.apply(r.argb(), color), r.w(), h, n), r.w(), h, 1);
        });
    }

    /** The picture of an item skin ("hammerclient:item/sword_fire") in this colour (below 0: as it is), or null while it is not ready. */
    static Made item(String texture, int color) {
        String key = texture + '/' + Integer.toHexString(color);
        return get(key, () -> {
            String path = texture.substring(texture.indexOf(':') + 1);
            Platform.Raw r = raw(path);
            if (r == null) return null;
            int h = r.h() > r.w() && r.h() % r.w() == 0 ? r.w() : r.h(), n = r.h() / h, time = 1;
            String meta = n > 1 ? FabricPlatform.INSTANCE.textures().text("hammerclient:textures/" + path + ".png.mcmeta") : null;
            if (meta != null && Json.parse(meta).getAsJsonObject().get("animation") instanceof JsonObject a && a.has("frametime")) time = Math.max(1, a.get("frametime").getAsInt());
            return new Ready(key, cut(color < 0 ? r.argb() : ForgeColor.apply(r.argb(), color), r.w(), h, n), r.w(), h, time);
        });
    }

    private static int[][] cut(int[] strip, int w, int h, int n) {
        int[][] out = new int[n][];
        for (int i = 0; i < n; i++) out[i] = java.util.Arrays.copyOfRange(strip, i * w * h, (i + 1) * w * h);
        return out;
    }

    /** White light of any shape as a texture ({@code pixels}: made the first time it is needed), or null while it is not ready. */
    static Made light(String key, int size, java.util.function.Supplier<int[]> pixels) {
        return get("light/" + key, () -> {
            int[] px = pixels.get();
            return px == null ? null : new Ready("light/" + key, new int[][] {px}, size, size, 1);
        });
    }

    /** What draws this frame of a made picture in one of the {@link Cosmetics#DRAWS} ways. */
    static RenderType type(Made m, int frame, int draw) {
        int way = frame * Cosmetics.DRAWS + draw;
        RenderType t = m.types[way];
        return t != null ? t : (m.types[way] = CosmeticsLayer.renderType(m.frames[frame], draw));
    }
}
