package pl.hammershop.client.fabric;

import net.fabricmc.loader.api.FabricLoader;
import net.fabricmc.loader.api.ModContainer;
import net.fabricmc.loader.impl.launch.FabricLauncherBase;
import pl.hammershop.client.core.Log;
import pl.hammershop.client.core.Warmup;

import java.io.BufferedReader;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeSet;
import java.util.stream.Stream;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;

/**
 * Joining a world makes the game load close to a thousand classes it has not used yet – its own, Sodium's, those of every other
 * mod, each one changed by the mixins on the way – and all of it happened inside one or two frames: the picture stood still
 * for the better part of a second (two or three on a laptop).
 *
 * Which classes these are depends on the game version and the mods, so the client learns it by itself: twenty seconds into the
 * first world the names of the classes loaded by then are written down (config/hammerclient/classes.gz), and from the next start
 * on a thread of the lowest priority loads them while the game reads its resources and the player looks at the menu. They
 * are loaded only, never run: what a class does when it is used for the first time stays where it was. A name that is no
 * longer there is passed over; other mods or another version of one – the list is learned again.
 */
public final class ClassWarmup {
    private static volatile boolean learned;
    private static int worldTicks;

    private ClassWarmup() {
    }

    /** The game starts: our own files and classes at once, then those of the list. */
    static void start(Runnable hooked) {
        thread("Hammer warm-up", Thread.NORM_PRIORITY - 1, () -> {
            hooked.run();
            Warmup.files();
            Thread.currentThread().setPriority(Thread.MIN_PRIORITY);
            List<String> names = read();
            learned = names != null;
            if (names == null) names = own();
            ClassLoader loader = ClassWarmup.class.getClassLoader();
            for (String name : names) {
                try {
                    Class.forName(name, false, loader);
                } catch (Throwable e) {
                    // gone since then, or a class that cannot be loaded at all – the game never asks for it either
                }
            }
        });
    }

    /** Every tick: twenty seconds into the first world the list is learned, when there is none for these mods yet. */
    static void tick(boolean inWorld) {
        if (learned || !inWorld || ++worldTicks < 400) return;
        learned = true;
        thread("Hammer class list", Thread.MIN_PRIORITY, () -> {
            try {
                write();
            } catch (IOException | RuntimeException | LinkageError e) {
                Log.warn("Lista klas do wczytania z wyprzedzeniem nie powstała", e); // the next world takes as long as this one
            }
        });
    }

    private static void thread(String name, int priority, Runnable work) {
        Thread t = new Thread(() -> {
            try {
                work.run();
            } catch (Throwable e) {
                Log.warn(name, e);
            }
        }, name);
        t.setDaemon(true);
        t.setPriority(priority);
        t.start();
    }

    private static Path file() {
        return FabricLoader.getInstance().getConfigDir().resolve("hammerclient").resolve("classes.gz");
    }

    /** The mods and their versions (the game and the loader are among them): another set needs another list. */
    private static String mods() {
        TreeSet<String> all = new TreeSet<>();
        for (ModContainer mod : FabricLoader.getInstance().getAllMods()) all.add(mod.getMetadata().getId() + "@" + mod.getMetadata().getVersion().getFriendlyString());
        return "1 " + all.size() + " " + Integer.toHexString(all.hashCode());
    }

    private static List<String> read() {
        Path file = file();
        if (!Files.isRegularFile(file)) return null;
        try (BufferedReader in = new BufferedReader(new InputStreamReader(new GZIPInputStream(Files.newInputStream(file)), StandardCharsets.UTF_8))) {
            if (!mods().equals(in.readLine())) return null;
            List<String> names = new ArrayList<>();
            for (String name = in.readLine(); name != null; name = in.readLine()) names.add(name);
            return names;
        } catch (IOException | RuntimeException e) {
            return null; // a damaged file is learned anew
        }
    }

    private static void write() throws IOException {
        List<String> names = new ArrayList<>();
        for (ModContainer mod : FabricLoader.getInstance().getAllMods()) {
            if (mod.getMetadata().getId().equals("java")) continue;
            for (Path root : mod.getRootPaths()) classes(root, names);
        }
        names.removeIf(name -> !FabricLauncherBase.getLauncher().isClassLoaded(name));
        Path file = file(), fresh = file.resolveSibling("classes.gz.tmp");
        Files.createDirectories(file.getParent());
        try (Writer out = new OutputStreamWriter(new GZIPOutputStream(Files.newOutputStream(fresh)), StandardCharsets.UTF_8)) {
            out.write(mods() + "\n");
            for (String name : names) out.write(name + "\n");
        }
        Files.move(fresh, file, StandardCopyOption.REPLACE_EXISTING);
    }

    /** Before the first list there is: every class of our own, so our screens open without a hitch from the first start on. */
    private static List<String> own() {
        List<String> names = new ArrayList<>();
        FabricLoader.getInstance().getModContainer("hammerclient").ifPresent(mod -> {
            for (Path root : mod.getRootPaths()) classes(root, names);
        });
        return names;
    }

    private static void classes(Path root, List<String> to) {
        try (Stream<Path> files = Files.walk(root)) {
            files.forEach(p -> {
                String name = root.relativize(p).toString();
                // (a class of the mixin packages is no class to load, and one under META-INF is for another Java)
                if (!name.endsWith(".class") || name.startsWith("META-INF") || name.endsWith("-info.class") || name.contains("mixin")) return;
                to.add(name.substring(0, name.length() - 6).replace('\\', '.').replace('/', '.'));
            });
        } catch (IOException | RuntimeException e) {
            // this mod's classes are loaded when they are needed, as always
        }
    }
}
