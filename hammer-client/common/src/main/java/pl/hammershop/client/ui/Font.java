package pl.hammershop.client.ui;

import com.google.gson.JsonElement;
import com.google.gson.JsonObject;

import java.io.InputStream;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * The smooth UI font (Montserrat) as pre-rendered glyph atlases: assets/hammerclient/textures/font/&lt;name&gt;_&lt;size&gt;.png
 * with metrics in assets/hammerclient/glyphs/&lt;name&gt;_&lt;size&gt;.json (see tools/gen_assets.py). Several sizes per weight,
 * so text stays sharp from small labels to big titles; the textures use linear filtering.
 */
public enum Font {
    MEDIUM("medium", 18, 36),
    BOLD("bold", 18, 36, 72, 144);

    private final Atlas[] atlases;

    Font(String name, int... sizes) {
        atlases = new Atlas[sizes.length];
        for (int i = 0; i < sizes.length; i++) atlases[i] = Atlas.load(name + "_" + sizes[i]);
    }

    /** The atlas for text that will be `realPx` framebuffer pixels tall: the smallest one that is big enough. */
    public Atlas atlas(float realPx) {
        for (Atlas a : atlases) if (a.size >= realPx * 0.9f) return a;
        return atlases[atlases.length - 1];
    }

    /** The same for this very text: the largest atlas has only letters, digits and what a song's line needs. */
    public Atlas atlas(float realPx, String text) {
        Atlas a = atlas(realPx);
        if (a.size <= 72) return a;
        for (int i = 0; i < text.length(); i++) if (!a.has.get(text.charAt(i))) return atlas(72);
        return a;
    }

    /**
     * Whether every character of the text is in this font. Words a player or a server typed (a server's name) can
     * hold anything – those are drawn with the game's own font instead.
     */
    public boolean covers(String text) {
        java.util.BitSet has = atlases[0].has;
        for (int i = 0; i < text.length(); i++) if (!has.get(text.charAt(i))) return false;
        return true;
    }

    /** How many characters of the text this font does not have. */
    public int missing(String text) {
        Atlas a = atlases[0];
        int n = 0;
        for (int i = 0; i < text.length(); i++) if (!a.has.get(text.charAt(i))) n++;
        return n;
    }

    private static final Map<String, Atlas> FORGE = new HashMap<>();

    /** The letters of an engraving or a pet's name: one of the forge's fonts (core/Forge FONTS), our plain ones for null. A capital is as tall in every one. */
    public static Atlas forge(String font) {
        return font == null ? BOLD.atlas(72) : FORGE.computeIfAbsent(font, f -> Atlas.load("forge_" + f));
    }

    public static final class Atlas {
        public final String texture;
        public final int size;
        public final int ascent;
        public final int descent;
        public final int texW;
        public final int texH;
        /** code point → x, y, w, h, xOffset, yOffset, advance (atlas pixels) */
        private final Map<Integer, float[]> glyphs = new HashMap<>();
        private final float[] fallback;
        /** The same for the characters below {@link #QUICK} – nearly every letter drawn – without a boxed number per look. */
        private final float[][] quick = new float[QUICK][];
        private static final int QUICK = 0x2200;
        /** The characters there are, for a quick look (asked for every word of the HUD). */
        private final java.util.BitSet has = new java.util.BitSet();

        private Atlas(String name, JsonObject json) {
            texture = "font/" + name;
            size = json.get("size").getAsInt();
            ascent = json.get("ascent").getAsInt();
            descent = json.get("descent").getAsInt();
            texW = json.get("texW").getAsInt();
            texH = json.get("texH").getAsInt();
            for (Map.Entry<String, JsonElement> e : json.getAsJsonObject("glyphs").entrySet()) {
                float[] g = new float[7];
                for (int i = 0; i < 7; i++) g[i] = e.getValue().getAsJsonArray().get(i).getAsFloat();
                glyphs.put(Integer.parseInt(e.getKey()), g);
                has.set(Integer.parseInt(e.getKey()));
                if (Integer.parseInt(e.getKey()) < QUICK) quick[Integer.parseInt(e.getKey())] = g;
            }
            fallback = glyphs.getOrDefault((int) '?', new float[] {0, 0, 0, 0, 0, 0, size / 2f});
        }

        static Atlas load(String name) {
            String path = "/assets/hammerclient/glyphs/" + name + ".json";
            try (InputStream in = Font.class.getResourceAsStream(path)) {
                if (in == null) throw new IllegalStateException("Missing font metrics " + path);
                return new Atlas(name, pl.hammershop.client.core.Json.parse(new InputStreamReader(in, StandardCharsets.UTF_8)).getAsJsonObject());
            } catch (java.io.IOException e) {
                throw new IllegalStateException(e);
            }
        }

        public float[] glyph(int codePoint) {
            float[] g = codePoint < QUICK ? quick[codePoint] : glyphs.get(codePoint);
            return g != null ? g : fallback;
        }

        /** Width of `text` in atlas pixels. */
        public float width(String text) {
            float w = 0;
            for (int i = 0; i < text.length(); i++) w += glyph(text.charAt(i))[6];
            return w;
        }
    }
}
