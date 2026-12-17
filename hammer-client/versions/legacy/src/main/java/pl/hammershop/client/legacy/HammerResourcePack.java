package pl.hammershop.client.legacy;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import net.minecraft.client.resource.ResourceMetadataProvider;
import net.minecraft.resource.ResourcePack;
import net.minecraft.util.Identifier;
import net.minecraft.util.MetadataSerializer;
import pl.hammershop.client.core.Json;

import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.FileNotFoundException;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.Reader;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Map;
import java.util.Set;

/**
 * Our assets for the old games, which load a mod's files only through Legacy Fabric API (not needed for anything
 * else): a resource pack that is always on and serves assets/hammerclient/ from the mod's jar. The key names are
 * kept as JSON for the newer games; the old ones read „key=value” .lang files, so those are made from the JSON.
 */
final class HammerResourcePack implements ResourcePack {
    static final HammerResourcePack INSTANCE = new HammerResourcePack();
    private static final String NAMESPACE = "hammerclient";

    private HammerResourcePack() {
    }

    private static String path(Identifier id) {
        return "/assets/" + id.getNamespace() + "/" + id.getPath();
    }

    /** lang/pl_PL.lang → lang/pl_pl.json */
    private static String jsonLang(Identifier id) {
        String p = id.getPath();
        if (!p.startsWith("lang/") || !p.endsWith(".lang")) return null;
        return "/assets/" + id.getNamespace() + "/" + p.substring(0, p.length() - 5).toLowerCase(java.util.Locale.ROOT) + ".json";
    }

    @Override
    public InputStream open(Identifier id) throws IOException {
        if (!NAMESPACE.equals(id.getNamespace())) throw new FileNotFoundException(id.toString());
        String json = jsonLang(id);
        if (json != null) return lang(json, id);
        InputStream in = HammerResourcePack.class.getResourceAsStream(path(id));
        if (in == null) throw new FileNotFoundException(id.toString());
        return in;
    }

    private static InputStream lang(String json, Identifier id) throws IOException {
        InputStream in = HammerResourcePack.class.getResourceAsStream(json);
        if (in == null) throw new FileNotFoundException(id.toString());
        StringBuilder out = new StringBuilder();
        try (Reader r = new InputStreamReader(in, StandardCharsets.UTF_8)) {
            JsonObject keys = Json.parse(r).getAsJsonObject();
            for (Map.Entry<String, JsonElement> e : keys.entrySet()) {
                if (!e.getValue().isJsonPrimitive()) continue;
                // one line per key; the game cuts at the first „=” only
                String value = e.getValue().getAsString().replace('\n', ' ').replace('\r', ' ');
                out.append(e.getKey()).append('=').append(value).append('\n');
            }
        } catch (RuntimeException e) {
            throw new IOException("zły plik języka " + json, e);
        }
        return new ByteArrayInputStream(out.toString().getBytes(StandardCharsets.UTF_8));
    }

    @Override
    public boolean contains(Identifier id) {
        if (!NAMESPACE.equals(id.getNamespace())) return false;
        String json = jsonLang(id);
        return HammerResourcePack.class.getResource(json != null ? json : path(id)) != null;
    }

    @Override
    public Set<String> getNamespaces() {
        return Collections.singleton(NAMESPACE);
    }

    @Override
    public <T extends ResourceMetadataProvider> T parseMetadata(MetadataSerializer serializer, String key) {
        return null; // no pack.mcmeta: nothing to list in the game's resource pack screen
    }

    @Override
    public BufferedImage getIcon() throws IOException {
        throw new FileNotFoundException("pack.png");
    }

    @Override
    public String getName() {
        return "Hammer Client";
    }
}
