package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.GsonBuilder;
import com.google.gson.reflect.TypeToken;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * „Lista zadań”: your own to-do list pinned on the HUD („zbierz 32 żelaza”, „zbuduj farmę”), kept per server /
 * singleplayer world in config/hammerclient/todo.json. Only you see it.
 */
public final class Todo {
    public static final class Task {
        public String text = "";
        public boolean done;
    }

    public static final int LIMIT = 12;
    public static final int MAX_TEXT = 40;

    private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
    private static Map<String, List<Task>> all = new LinkedHashMap<>();
    private static Path file;
    private static boolean dirty;

    private Todo() {
    }

    public static void load(Path configDir) {
        all = new LinkedHashMap<>();
        dirty = false;
        file = configDir.resolve("hammerclient").resolve("todo.json");
        try {
            if (!Files.exists(file)) return;
            Map<String, List<Task>> read = GSON.fromJson(Files.readString(file, StandardCharsets.UTF_8), new TypeToken<Map<String, List<Task>>>() {
            }.getType());
            if (read == null) return;
            for (Map.Entry<String, List<Task>> e : read.entrySet()) {
                List<Task> list = new ArrayList<>();
                if (e.getValue() != null) {
                    for (Task t : e.getValue()) {
                        if (t == null || list.size() >= LIMIT) continue;
                        t.text = clean(t.text);
                        if (!t.text.isEmpty()) list.add(t);
                    }
                }
                if (e.getKey() != null && !list.isEmpty()) all.put(e.getKey(), list);
            }
        } catch (Exception e) {
            Log.warn("Nie udało się wczytać listy zadań – zaczynam od pustej", e);
            Json.keepBroken(file); // the next save would replace it for good
        }
    }

    public static void save() {
        if (!dirty || file == null) return;
        dirty = false;
        try {
            Files.createDirectories(file.getParent());
            Path tmp = file.resolveSibling("todo.json.tmp");
            Files.writeString(tmp, GSON.toJson(all), StandardCharsets.UTF_8);
            Files.move(tmp, file, java.nio.file.StandardCopyOption.REPLACE_EXISTING);
        } catch (Exception e) {
            Log.warn("Nie udało się zapisać listy zadań", e);
        }
    }

    /** One line without control characters, at most {@link #MAX_TEXT} long. */
    public static String clean(String text) {
        if (text == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (c >= 32 && c != 127 && c != '§') b.append(c);
        }
        String s = b.toString().trim().replaceAll(" {2,}", " ");
        return s.length() > MAX_TEXT ? s.substring(0, MAX_TEXT).trim() : s;
    }

    /** The tasks of a world (never null; change them through the methods here). */
    public static List<Task> of(String worldKey) {
        List<Task> list = all.get(worldKey);
        return list != null ? list : List.of();
    }

    /** Adds a task; false for an empty text, a full list or outside a world. */
    public static boolean add(String worldKey, String text) {
        String t = clean(text);
        if (worldKey == null || worldKey.isEmpty() || t.isEmpty()) return false;
        List<Task> list = all.computeIfAbsent(worldKey, k -> new ArrayList<>());
        if (list.size() >= LIMIT) return false;
        Task task = new Task();
        task.text = t;
        list.add(task);
        dirty = true;
        return true;
    }

    public static void toggle(Task t) {
        t.done = !t.done;
        dirty = true;
    }

    public static void remove(String worldKey, Task t) {
        List<Task> list = all.get(worldKey);
        if (list != null && list.remove(t)) {
            if (list.isEmpty()) all.remove(worldKey);
            dirty = true;
        }
    }

    /** Takes the ticked tasks off the list; how many went. */
    public static int clearDone(String worldKey) {
        List<Task> list = all.get(worldKey);
        if (list == null) return 0;
        int before = list.size();
        list.removeIf(t -> t.done);
        if (list.size() != before) dirty = true;
        if (list.isEmpty()) all.remove(worldKey);
        return before - list.size();
    }

    /** How many are still to do. */
    public static int open(String worldKey) {
        int n = 0;
        for (Task t : of(worldKey)) if (!t.done) n++;
        return n;
    }
}
