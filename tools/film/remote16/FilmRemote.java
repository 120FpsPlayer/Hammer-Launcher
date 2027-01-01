package film;

import net.fabricmc.api.ClientModInitializer;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.core.Entrances;
import pl.hammershop.client.module.Module;
import pl.hammershop.client.module.Modules;
import pl.hammershop.client.module.Setting;

import java.nio.file.*;
import java.util.List;
import java.util.concurrent.Executor;

/**
 * For filming only (never shipped): does what a click in Hammer Client's own panel does – switches a module, picks an
 * option, a mood, „Wypróbuj” of an entrance – when a line lands in config/film.txt, so a take needs no panel on screen.
 *   look | cam <yaw> <pitch> | eyes | other <uuid> <index>
 *   forge <thing> | mods | menu | esc | servers | hudedit | ping <kind> | emote <id> | spray <id>
 *   on <module> | off <module> | set <module> <setting> <value> | mood <index|-1> | enter <index> | reset <module>
 */
public final class FilmRemote implements ClientModInitializer {
    @Override
    public void onInitializeClient() {
        Thread t = new Thread(() -> {
            Path f = Path.of("config", "film.txt");
            Executor game = null;
            while (true) {
                try {
                    Thread.sleep(2);
                    if (!Files.exists(f)) continue;
                    List<String> lines = Files.readAllLines(f);
                    Files.delete(f);
                    if (game == null) game = (Executor) Class.forName("net.minecraft.class_310").getMethod("method_1551").invoke(null);
                    for (String l : lines) game.execute(() -> run(l.trim()));
                } catch (Throwable e) {
                    System.out.println("[film] " + e);
                }
            }
        }, "film-remote");
        t.setDaemon(true);
        t.start();
    }

    private static void set(Object o, String field, Object v) throws Exception {
        var f = o.getClass().getDeclaredField(field);
        f.setAccessible(true);
        f.set(o, v);
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private static void run(String line) {
        try {
            if (line.isEmpty()) return;
            String[] a = line.split(" ", 4);
            switch (a[0]) {
                case "on" -> Modules.byId(a[1]).setEnabled(true);
                case "off" -> Modules.byId(a[1]).setEnabled(false);
                case "mood" -> {
                    int i = Integer.parseInt(a[1]);
                    if (i < 0) Modules.moods.setEnabled(false);
                    else Modules.moods.pick(i);
                }
                case "enter" -> Entrances.tryOut(Integer.parseInt(a[1]));
                case "panel" -> Hammer.open(new pl.hammershop.client.screens.ModMenuScreen(Modules.byId(a[1])));
                case "close" -> Hammer.platform().show(null);
                case "forge" -> Hammer.open(new pl.hammershop.client.screens.StyleForgeScreen(a[1]));
                case "menu" -> Hammer.open(new pl.hammershop.client.screens.MainMenuScreen());
                case "esc" -> Hammer.open(new pl.hammershop.client.screens.GameMenuScreen());
                case "servers" -> Hammer.open(new pl.hammershop.client.screens.ServersScreen());
                case "hudedit" -> Hammer.open(new pl.hammershop.client.screens.HudEditorScreen());
                case "mods" -> Hammer.open(new pl.hammershop.client.screens.ModMenuScreen());
                case "ping" -> pl.hammershop.client.core.Pings.ping(a[1]);
                case "emote" -> pl.hammershop.client.core.Emotes.play(a[1]);
                case "crew" -> {
                    // an emote of a crew, as the website would start it for everybody: crew <emote> <name> <name> …
                    String[] n = line.split(" ");
                    List<String> ids = new java.util.ArrayList<>();
                    ids.add(Hammer.game().playerUuid().replace("-", ""));
                    for (int i = 2; i < n.length; i++) for (var q : Hammer.game().playersAround(64)) if (q.name().equals(n[i])) ids.add(q.uuid());
                    long at = System.currentTimeMillis() + 400;
                    var of = pl.hammershop.client.core.Emotes.class.getDeclaredField("OTHERS");
                    of.setAccessible(true);
                    for (int i = 1; i < ids.size(); i++) ((java.util.Map) of.get(null)).put(ids.get(i), new pl.hammershop.client.core.Emotes.Playing(n[1], at, null, i, List.copyOf(ids)));
                    var b = pl.hammershop.client.core.Emotes.class.getDeclaredMethod("begin", pl.hammershop.client.core.Emotes.Playing.class);
                    b.setAccessible(true);
                    b.invoke(null, new pl.hammershop.client.core.Emotes.Playing(n[1], at, null, 0, List.copyOf(ids)));
                }
                case "replay" -> {
                    var r = Hammer.replay();
                    switch (a[1]) {
                        case "turn" -> r.turnBy(Float.parseFloat(a[2]), Float.parseFloat(a[3]));
                        case "closer" -> r.closer(Float.parseFloat(a[2]));
                        case "speed" -> r.setSpeed(Float.parseFloat(a[2]));
                        case "orbit" -> r.setOrbit(a[2].equals("1"));
                        case "again" -> r.again();
                        case "seek" -> r.seek(Float.parseFloat(a[2]));
                        case "from" -> {
                            // plays from so many seconds before the kill (or the death) of the moment that is open
                            Object m = r.moment();
                            java.util.function.Function<String, Object> get = (name) -> {
                                try {
                                    var f = m.getClass().getDeclaredField(name);
                                    f.setAccessible(true);
                                    return f.get(m);
                                } catch (ReflectiveOperationException e) {
                                    throw new IllegalStateException(e);
                                }
                            };
                            int from = (Integer) get.apply("from"), to = (Integer) get.apply("to"), when = to;
                            for (Object o : (Iterable<?>) get.apply("events")) {
                                var e = (pl.hammershop.client.core.Replay.Event) o;
                                if (e.what() == get.apply("what")) when = e.tick();
                            }
                            r.again();
                            r.seek((when - from - Float.parseFloat(a[2]) * 20) / (to - from));
                            System.out.println("[film] replay of " + get.apply("what") + ", " + (to - from) + " ticks, the blow at " + (when - from));
                        }
                        default -> System.out.println("[film] ? " + line);
                    }
                }
                case "spray" -> pl.hammershop.client.core.Sprays.fromWheel(a[1]);
                case "look" -> Hammer.config().reloadLook();
                case "other" -> {
                    var m = Entrances.class.getDeclaredMethod("begin", String.class, int.class, long.class, long.class);
                    m.setAccessible(true);
                    long now = System.currentTimeMillis();
                    m.invoke(null, a[1], Integer.parseInt(a[2]), now, now);
                }
                case "name" -> {
                    // the entrance of a player nearby, by name
                    var m = Entrances.class.getDeclaredMethod("begin", String.class, int.class, long.class, long.class);
                    m.setAccessible(true);
                    long now = System.currentTimeMillis();
                    for (var n : Hammer.game().playersAround(64)) if (n.name().equals(a[1])) m.invoke(null, n.uuid(), Integer.parseInt(a[2]), now, now);
                }
                case "cam" -> {
                    // Freelook („toggle”) as if its key was pressed, looking this way
                    var fl = Modules.freelook;
                    set(fl, "yaw", Float.parseFloat(a[1]));
                    set(fl, "pitch", Float.parseFloat(a[2]));
                    if (!fl.active()) {
                        set(fl, "savedCamera", 0);
                        Hammer.platform().setCameraMode(1);
                        set(fl, "active", true);
                    }
                }
                case "eyes" -> {
                    set(Modules.freelook, "active", false);
                    Hammer.platform().setCameraMode(0);
                }
                case "hud" -> Hammer.config().hudVisible = a[1].equals("1");
                case "set" -> {
                    Module m = Modules.byId(a[1]);
                    boolean found = false;
                    for (Setting s : m.settings) {
                        if (!s.id.equals(a[2])) continue;
                        found = true;
                        if (s instanceof Setting.Choice c) {
                            int k = -1;
                            for (int i = 0; i < c.options.length; i++) if (c.options[i].equals(a[3])) k = i;
                            c.set(k < 0 ? Integer.parseInt(a[3]) : k);
                        } else if (s instanceof Setting.Bool b) b.set(a[3].equals("1") || a[3].equals("true"));
                        else if (s instanceof Setting.Slider d) d.set(Float.parseFloat(a[3]));
                        else if (s instanceof Setting.Color d) d.set((int) Long.parseLong(a[3], 16));
                    }
                    if (!found) System.out.println("[film] no setting " + line);
                }
                default -> System.out.println("[film] ? " + line);
            }
            System.out.println("[film] ok " + line);
        } catch (Throwable e) {
            System.out.println("[film] " + line + " -> " + e);
        }
    }
}
