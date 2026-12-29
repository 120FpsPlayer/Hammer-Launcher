package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * What our server screen remembers by itself, by a server's address: the starred servers („Ulubione”) and when the
 * player last joined each one through our screen. It lives in config/hammerclient/servers.json on this computer –
 * the game's own servers.dat is never changed for it and nothing of it is sent anywhere.
 */
public final class ServerMemory {
    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    /** No more addresses than this are remembered (the oldest joins go first). */
    private static final int MAX = 400;

    private static final class Data {
        List<String> stars = new ArrayList<>();
        Map<String, Long> played = new LinkedHashMap<>();
    }

    private static Data data = new Data();
    private static Path file;

    private ServerMemory() {
    }

    public static void load(Path configDir) {
        data = new Data();
        file = configDir.resolve("hammerclient").resolve("servers.json");
        try {
            if (!Files.exists(file)) return;
            Data read = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), Data.class);
            if (read == null) return;
            if (read.stars != null) for (String s : read.stars) if (s != null && !s.isBlank() && !data.stars.contains(key(s))) data.stars.add(key(s));
            if (read.played != null) read.played.forEach((k, v) -> {
                if (k != null && v != null && v > 0) data.played.put(key(k), v);
            });
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać ulubionych serwerów – zaczynam od pustej listy", e);
            Json.keepBroken(file); // the next save would replace it for good
        }
    }

    private static void save() {
        if (file == null) return;
        try {
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling("servers.json.tmp");
            Files.writeString(tmp, GSON.toJson(data), StandardCharsets.UTF_8);
            Files.move(tmp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać ulubionych serwerów", e);
        }
    }

    /** One spelling per server: no spaces round it, small letters. */
    public static String key(String address) {
        return address == null ? "" : address.trim().toLowerCase(java.util.Locale.ROOT);
    }

    public static boolean starred(String address) {
        return data.stars.contains(key(address));
    }

    /** Stars a server or takes the star off; returns whether it is starred now. */
    public static boolean toggleStar(String address) {
        String k = key(address);
        if (k.isEmpty()) return false;
        boolean now = !data.stars.remove(k);
        if (now) data.stars.add(k);
        save();
        return now;
    }

    public static int stars() {
        return data.stars.size();
    }

    /** When the player last joined this server through our screen (milliseconds), or 0. */
    public static long played(String address) {
        Long at = data.played.get(key(address));
        return at == null ? 0 : at;
    }

    public static void joined(String address, long now) {
        String k = key(address);
        if (k.isEmpty()) return;
        data.played.remove(k);
        data.played.put(k, now);
        while (data.played.size() > MAX) data.played.remove(data.played.keySet().iterator().next());
        save();
    }
}
