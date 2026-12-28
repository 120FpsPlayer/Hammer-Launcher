package pl.hammershop.client.core;

import com.google.gson.JsonElement;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Our texts: assets/hammerclient/lang/pl_pl.json for Polish players, en_us.json for everyone else. */
public final class Lang {
    private static final String PREFIX = "hammerclient.";
    private static final Map<String, String> TEXTS = new HashMap<>();
    private static String loaded = "";

    private Lang() {
    }

    public static void load(String code) {
        String lang = code != null && code.toLowerCase().startsWith("pl") ? "pl_pl" : "en_us";
        if (lang.equals(loaded)) return;
        TEXTS.clear();
        read("en_us");
        if (!lang.equals("en_us")) read(lang);
        loaded = lang;
    }

    private static void read(String lang) {
        try (InputStream in = Lang.class.getResourceAsStream("/assets/hammerclient/lang/" + lang + ".json")) {
            if (in == null) return;
            for (Map.Entry<String, JsonElement> e : pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject().entrySet()) {
                // (kept under the short name they are asked for by – hundreds of times a frame)
                if (e.getKey().startsWith(PREFIX)) TEXTS.put(e.getKey().substring(PREFIX.length()), e.getValue().getAsString());
            }
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać tłumaczeń " + lang, e);
        }
    }

    public static boolean has(String key) {
        return TEXTS.containsKey(key);
    }

    /** Text for "hammerclient.&lt;key&gt;"; each %s is replaced by the next argument. */
    public static String t(String key, Object... args) {
        String s = TEXTS.get(key);
        if (s == null) return key;
        if (args.length == 0) return s;
        StringBuilder out = new StringBuilder(s.length() + 16);
        int from = 0;
        for (Object a : args) {
            int at = s.indexOf("%s", from);
            if (at < 0) break;
            out.append(s, from, at).append(a);
            from = at + 2;
        }
        return out.append(s, from, s.length()).toString();
    }
}
