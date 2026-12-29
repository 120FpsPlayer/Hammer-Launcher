package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;

import java.io.IOException;
import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;

/**
 * Reading JSON with the Gson every supported Minecraft brings along – Gson 2.8.0 up to 1.17.1 has no
 * JsonParser.parseReader / parseString yet, so those are never used (common compiles against Gson 2.8.0).
 * Like them, an empty document is JSON null and text after the document is an error.
 */
public final class Json {
    private static final Gson GSON = new Gson();

    private Json() {
    }

    public static JsonElement parse(Reader reader) {
        JsonElement element = GSON.fromJson(reader, JsonElement.class);
        return element == null ? JsonNull.INSTANCE : element;
    }

    public static JsonElement parse(String text) {
        JsonElement element = GSON.fromJson(text, JsonElement.class);
        return element == null ? JsonNull.INSTANCE : element;
    }

    /** A file of the player's that cannot be read (cut off, edited by hand) is kept beside as "<name>.broken" before anything is saved over it. */
    public static void keepBroken(Path file) {
        try {
            if (file != null && Files.exists(file)) Files.copy(file, file.resolveSibling(file.getFileName() + ".broken"), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException | RuntimeException e) {
            Log.warn("Nie udało się odłożyć uszkodzonego pliku " + file.getFileName(), e);
        }
    }
}
