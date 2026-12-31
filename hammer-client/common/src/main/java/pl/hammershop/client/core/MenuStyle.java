package pl.hammershop.client.core;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonPrimitive;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.api.Platform;
import pl.hammershop.client.api.Platform.Feature;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * „Wygląd menu gry” (the owner, 30 December: „żebyś mógł se wybrać, czy chcesz klasyczny, tylko w stylu Hammera, czy ten
 * customowy”): HAMMER – our own screens for worlds, servers, Realms, the settings and Esc; CLASSIC – the game's own ones,
 * arranged as everybody knows them, in our look (fabric.GameDress). OWN: single screens were switched by hand.
 *
 * <p>One choice, two doors to it – here and in the launcher's settings; what was picked last counts:
 * game → launcher config/hammerclient-menus.json { at, style }, launcher → game "menus" { at, style } in its file.
 */
public final class MenuStyle {
    public static final String HAMMER = "hammer", CLASSIC = "classic", OWN = "own";
    public static final String FILE = "hammerclient-menus.json";

    private MenuStyle() {
    }

    /** This game version has screens of ours to choose from. */
    public static boolean offered() {
        Platform p = Hammer.platform();
        return p != null && p.supports(Feature.SERVERS_SCREEN);
    }

    /** Which look the switches of {@code c} make – of the screens this game version has. */
    public static String current(Config c) {
        Platform p = Hammer.platform();
        boolean any = false, all = true;
        Object[][] screens = {{Feature.PAUSE_SCREEN, c.pauseScreen}, {Feature.WORLDS_SCREEN, c.worldsScreen}, {Feature.REALMS_SCREEN, c.realmsScreen}, {Feature.SERVERS_SCREEN, c.serversScreen}, {Feature.OPTIONS_SCREEN, c.settingsScreen}};
        for (Object[] s : screens) {
            if (p != null && !p.supports((Feature) s[0])) continue;
            any |= (Boolean) s[1];
            all &= (Boolean) s[1];
        }
        return all ? HAMMER : any ? OWN : CLASSIC;
    }

    public static void pick(String style) {
        Config c = Hammer.config();
        if (c == null) return;
        put(c, style);
        told(c, style);
    }

    /** One screen switched by hand: `set` does it, the launcher hears what it makes of the whole. */
    public static void one(Runnable set) {
        set.run();
        Config c = Hammer.config();
        if (c != null) told(c, current(c));
    }

    private static void told(Config c, String style) {
        c.menusAt = Math.max(System.currentTimeMillis(), c.menusAt + 1);
        c.markDirty();
        write(c, style);
    }

    private static void put(Config c, String style) {
        boolean own = !CLASSIC.equals(style);
        c.pauseScreen = own;
        c.worldsScreen = own;
        c.realmsScreen = own;
        c.serversScreen = own;
        c.settingsScreen = own;
        if (!own) c.gameScreens = true; // the classic look is the game's screens in ours
    }

    /** The launcher's file: { at, style } – newer than the last pick here, it counts. */
    static void read(Config c, JsonElement e) {
        if (!(e instanceof JsonObject o) || !(o.get("at") instanceof JsonPrimitive at) || !at.isNumber() || !(o.get("style") instanceof JsonPrimitive style)) return;
        long when = at.getAsLong();
        String which = style.getAsString();
        if (when <= c.menusAt || !which.equals(HAMMER) && !which.equals(CLASSIC)) return;
        c.menusAt = when;
        put(c, which);
        c.markDirty();
    }

    private static void write(Config c, String style) {
        JsonObject o = new JsonObject();
        o.addProperty("at", c.menusAt);
        o.addProperty("style", style);
        write(c, FILE, o);
    }

    /** A small file for the launcher in the game's config folder – there whole or not at all. */
    static void write(Config c, String name, JsonObject o) {
        if (c.directory() == null) return;
        Path file = c.directory().resolve(name);
        try {
            Path part = c.directory().resolve(name + ".tmp");
            Files.writeString(part, o.toString(), StandardCharsets.UTF_8);
            try {
                Files.move(part, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (java.io.IOException held) {
                Files.move(part, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać pliku dla launchera: " + name, e);
        }
    }
}
