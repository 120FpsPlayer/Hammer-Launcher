package pl.hammershop.client.core;

import com.google.gson.Gson;
import com.google.gson.JsonElement;
import com.google.gson.JsonNull;

import java.io.Reader;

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
}
