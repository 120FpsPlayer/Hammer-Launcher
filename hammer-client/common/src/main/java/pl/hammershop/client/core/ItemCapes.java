package pl.hammershop.client.core;

import pl.hammershop.client.Hammer;

import java.io.ByteArrayOutputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.regex.Pattern;

/**
 * Item capes (Przedmioty na kod): capes the owner makes from a picture of his own, unlocked with a code in the
 * launcher. The id is "item/&lt;key&gt;" – the key is opaque (the shop makes it from the item and its picture, so a new
 * picture is a new key) – and the picture comes from the shop: GET &lt;api&gt;/items/&lt;key&gt;.png, a PNG in the cape
 * layout (2:1, 64×32 up to 1024×512), at most 256 KB.
 *
 * <p>Downloaded in the background, kept in memory (at most {@link #MAX} different ones), a failed one tried again
 * after a few minutes at the earliest. Nothing here can ever stall or break the game: anything that is not such a
 * picture just means "no cape" – the player has no Hammer cape until it is there.
 */
public final class ItemCapes {
    /** The cape id of an item cape: "item/" + its key – the texture is hammerclient:textures/capes/item/&lt;key&gt;.png. */
    public static final String PREFIX = "item/";
    private static final Pattern KEY = Pattern.compile("[a-z0-9]{6,40}");
    /** At most this many different item capes are kept (and get a texture) – a crowded server cannot fill the memory. */
    public static final int MAX = 128;
    static final int MAX_BYTES = 256 * 1024;
    static final int MIN_WIDTH = 64;
    static final int MAX_WIDTH = 1024;
    /** A picture that could not be had is asked for again after this long at the earliest. */
    static final long RETRY_MS = 5 * 60_000L;
    /** Downloads on their way at the same time. */
    private static final int AT_ONCE = 4;
    private static final byte[] SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};

    private static final Map<String, byte[]> READY = new ConcurrentHashMap<>();
    /** When a picture last failed (System.currentTimeMillis()). */
    private static final Map<String, Long> FAILED = new ConcurrentHashMap<>();
    private static final Set<String> LOADING = ConcurrentHashMap.newKeySet();
    private static volatile boolean noHttp;
    private static HttpClient http;

    private ItemCapes() {
    }

    /** Is this an item cape id ("item/" and a key of 6–40 small letters and digits)? */
    public static boolean valid(String id) {
        return id != null && id.startsWith(PREFIX) && KEY.matcher(id.substring(PREFIX.length())).matches();
    }

    /**
     * The picture of an item cape (a checked PNG) – or null while it is being downloaded, could not be had, or for
     * anything that is not an item cape. Asked every frame for every player who wears one: it never waits, it only
     * starts the download when needed.
     */
    public static byte[] bytes(String id) {
        Config c = Hammer.config();
        return c == null ? null : bytes(id, c.api, System.currentTimeMillis());
    }

    static byte[] bytes(String id, String api, long now) {
        if (!valid(id)) return null;
        byte[] png = READY.get(id);
        if (png != null) return png;
        if (api == null || api.isEmpty() || noHttp || LOADING.size() >= AT_ONCE || READY.size() + LOADING.size() >= MAX) return null;
        Long failed = FAILED.get(id);
        if (failed != null && now - failed < RETRY_MS) return null;
        if (LOADING.add(id)) load(id, api);
        return null;
    }

    /** Downloads one picture in the background; done (either way) when the returned future is. */
    static CompletableFuture<?> load(String id, String api) {
        try {
            HttpRequest req = HttpRequest.newBuilder(URI.create(api + "/items/" + id.substring(PREFIX.length()) + ".png"))
                    .timeout(Duration.ofSeconds(10)).header("Accept", "image/png").header("User-Agent", "HammerClient/" + Hammer.version()).GET().build();
            return client().sendAsync(req, ItemCapes::subscriber).orTimeout(15, TimeUnit.SECONDS).whenComplete((res, err) -> {
                try {
                    byte[] png = err == null && res != null && res.statusCode() == 200 ? res.body() : null;
                    if (png != null && capeSize(png) != null) {
                        READY.put(id, png);
                        FAILED.remove(id);
                    } else failed(id);
                } finally {
                    LOADING.remove(id);
                }
            });
        } catch (RuntimeException e) {
            failed(id);
            LOADING.remove(id);
        } catch (LinkageError e) {
            // a Java runtime without the HTTP client: item capes are simply not shown
            noHttp = true;
            LOADING.remove(id);
        }
        return CompletableFuture.completedFuture(null);
    }

    private static void failed(String id) {
        if (FAILED.size() >= 4 * MAX) FAILED.clear(); // only a hint when to ask again – never a list that grows for ever
        FAILED.put(id, System.currentTimeMillis());
    }

    private static synchronized HttpClient client() {
        if (http == null) http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(6)).followRedirects(HttpClient.Redirect.NORMAL).build();
        return http;
    }

    /** Only a 200 answer of at most MAX_BYTES is read – anything else is cut off at once (the body is then null). */
    private static HttpResponse.BodySubscriber<byte[]> subscriber(HttpResponse.ResponseInfo info) {
        long length = info.headers().firstValueAsLong("Content-Length").orElse(-1L);
        return new Capped(info.statusCode() == 200 && length <= MAX_BYTES ? MAX_BYTES : -1);
    }

    /**
     * {width, height} of a PNG in the cape layout – 2:1, from 64×32 up to 1024×512 in whole steps of 64×32, at most
     * MAX_BYTES – or null for anything else. Read from the file's header (its first chunk); the game reads the pixels.
     */
    public static int[] capeSize(byte[] png) {
        if (png == null || png.length < 33 || png.length > MAX_BYTES) return null;
        for (int i = 0; i < SIGNATURE.length; i++) if (png[i] != SIGNATURE[i]) return null;
        // the first chunk must be IHDR (13 bytes): width and height first
        if (uint32(png, 8) != 13 || png[12] != 'I' || png[13] != 'H' || png[14] != 'D' || png[15] != 'R') return null;
        long w = uint32(png, 16);
        long h = uint32(png, 20);
        if (w != h * 2 || w < MIN_WIDTH || w > MAX_WIDTH || w % MIN_WIDTH != 0) return null;
        return new int[] {(int) w, (int) h};
    }

    private static long uint32(byte[] b, int at) {
        return ((b[at] & 0xFFL) << 24) | ((b[at + 1] & 0xFFL) << 16) | ((b[at + 2] & 0xFFL) << 8) | (b[at + 3] & 0xFFL);
    }

    /** This picture is being downloaded right now. */
    static boolean loading(String id) {
        return LOADING.contains(id);
    }

    /** Forgets everything (the tests start clean). */
    static void clear() {
        READY.clear();
        FAILED.clear();
        LOADING.clear();
        noHttp = false;
    }

    /** Collects a body of at most `limit` bytes; a longer one (or limit -1) is cancelled and gives null. */
    private static final class Capped implements HttpResponse.BodySubscriber<byte[]> {
        private final int limit;
        private final CompletableFuture<byte[]> body = new CompletableFuture<>();
        private final ByteArrayOutputStream out = new ByteArrayOutputStream();
        private Flow.Subscription subscription;

        Capped(int limit) {
            this.limit = limit;
        }

        @Override
        public CompletionStage<byte[]> getBody() {
            return body;
        }

        @Override
        public void onSubscribe(Flow.Subscription s) {
            subscription = s;
            if (limit < 0) {
                s.cancel();
                body.complete(null);
            } else s.request(Long.MAX_VALUE);
        }

        @Override
        public void onNext(List<ByteBuffer> items) {
            if (body.isDone()) return;
            for (ByteBuffer b : items) {
                if (out.size() + b.remaining() > limit) {
                    subscription.cancel();
                    body.complete(null);
                    return;
                }
                byte[] chunk = new byte[b.remaining()];
                b.get(chunk);
                out.writeBytes(chunk);
            }
        }

        @Override
        public void onError(Throwable t) {
            body.completeExceptionally(t);
        }

        @Override
        public void onComplete() {
            body.complete(out.toByteArray());
        }
    }
}
