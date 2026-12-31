package pl.hammershop.client.core;

import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * What Hammer+ gives. The launcher writes the set as "plusSet"; Hammer+ then covers just those (and what the player owns),
 * and a file without it (an older launcher) keeps Hammer+ = every look. Since 27 December (the owner's rules for 2.1.1) the
 * website's set is every look of the shop – {@link #theWebsitesDefaultSetIsKnownHere} – and an active Hammer+ wears it
 * all; what it never lends, whatever a file says: a title (bought or earned) and the things of a season (won in it). The
 * small set below is what launchers before 2.1.1 write, and what the owner's switches can still make of it. Skies are no
 * look of the shop since 18 December: Hammer+ gives every one (SkyModule).
 */
class PlusSetTest {
    /** A small set, as launchers 2.0.1 – 2.0.7 write it. */
    static final String SET = "{\"capes\":[\"gold\",\"royal\",\"frost\",\"crimson\"],\"wings\":[\"angel\",\"dragon\",\"butterfly\",\"phoenix\"],"
            + "\"halo\":[\"halo\",\"halofrost\",\"halofire\",\"halorainbow\"],\"hat\":[\"crown\",\"tophat\",\"santa\",\"wizard\"],"
            + "\"pet\":[\"fox\",\"babydragon\",\"ghost\",\"bee\"],\"trail\":[\"sparkle\",\"flame\",\"hearts\",\"snow\"],"
            + "\"emotes\":[\"wave\",\"dance\",\"clap\",\"cheer\"],\"skies\":[\"sky_space\",\"sky_blackhole\",\"sky_eclipse\",\"sky_retro\",\"sky_nebula\",\"sky_bloodmoon\",\"sky_golden\",\"sky_dawn\",\"sky_pastel\",\"sky_icy\",\"sky_storm\","
            + "\"sky_toxic\",\"sky_ocean\",\"sky_alien\",\"sky_rainbow\",\"sky_cherry\",\"sky_amethyst\",\"sky_neon\",\"sky_ringworld\",\"sky_moonrise\",\"sky_comet\",\"sky_violet\"],"
            + "\"sword\":[\"sword_hammer\",\"sword_fire\",\"sword_ice\",\"sword_neon\"],\"pickaxe\":[\"pickaxe_hammer\",\"pickaxe_fire\",\"pickaxe_ice\",\"pickaxe_neon\"],"
            + "\"bow\":[\"bow_hammer\",\"bow_fire\",\"bow_ice\",\"bow_neon\"],"
            + "\"shield\":[\"shield_hammer\",\"shield_fire\",\"shield_ice\",\"shield_neon\"],\"axe\":[\"axe_hammer\",\"axe_fire\",\"axe_ice\",\"axe_neon\"],\"trident\":[\"trident_hammer\",\"trident_fire\",\"trident_ice\",\"trident_neon\"],"
            + "\"title\":[\"title_pvpking\",\"title_builder\",\"title_legend\",\"title_boss\"],\"entrance\":[\"entrance_lightning\",\"entrance_portal\",\"entrance_fireworks\",\"entrance_confetti\"],\"spray\":[\"spray_crown\",\"spray_flame\",\"spray_skull\",\"spray_dragon\"],"
            + "\"shirt\":[\"hoodie\",\"suit\",\"leather\",\"tracksuit\"],\"pants\":[\"jeans\",\"joggers\",\"camo\",\"shorts\"],"
            + "\"shoes\":[\"sneakers\",\"boots\",\"goldshoes\",\"neonkicks\"],\"hands\":[\"mittens\",\"boxinggloves\",\"goldbracelets\",\"cybergauntlets\"],\"neck\":[\"scarf\",\"goldchain\",\"tie\",\"bowtie\"],\"face\":[\"glasses\",\"sunglasses\",\"ninjamask\",\"bandana\"],"
            + "\"back\":[\"backpack\",\"katana\",\"jetpack\",\"backguitar\"],\"aura\":[\"magiccircle\",\"stars\",\"planets\",\"bubble\"]}";

    private static Path dir(String json) throws Exception {
        Path dir = Files.createTempDirectory("hammer-plusset");
        if (json != null) Files.writeString(dir.resolve("hammerclient-launcher.json"), json);
        return dir;
    }

    private static Config launcher(String json) throws Exception {
        return Config.load(dir(json));
    }

    private static final String PLUS = "\"plus\":{\"active\":true,\"until\":0}";

    @Test
    void theSetIsReadAndAnOlderFileCoversEverything() throws Exception {
        Config set = launcher("{" + PLUS + ",\"plusSet\":" + SET + "}");
        assertTrue(set.plusListed());
        assertTrue(set.plusCovers(Config.UNLOCKED_CAPES, "royal"));
        assertFalse(set.plusCovers(Config.UNLOCKED_CAPES, "flame"), "a moving cape is bought");
        assertTrue(set.plusCovers(Config.UNLOCKED_SKIES, "sky_retro"));
        assertTrue(set.plusCovers(Config.UNLOCKED_SKIES, "sky_violet"), "every sky comes with Hammer+ (18 December)");
        assertFalse(set.plusCovers(Cosmetics.HAT, "angel"), "a slot's own list only");
        assertFalse(set.plusCovers(Cosmetics.HAT, null));

        // an older launcher (no field) or a broken one: Hammer+ covers everything, as before
        for (String old : new String[] {"{" + PLUS + "}", "{" + PLUS + ",\"plusSet\":[\"gold\"]}", "{" + PLUS + ",\"plusSet\":\"all\"}", "{" + PLUS + ",\"plusSet\":null}"}) {
            Config c = launcher(old);
            assertFalse(c.plusListed(), old);
            assertTrue(c.plusCovers(Config.UNLOCKED_CAPES, "flame"), old);
            assertTrue(c.plusCovers(Config.UNLOCKED_EMOTES, "hug"), old);
        }
        assertFalse(launcher(null).plusListed(), "no file at all");

        // a list left out – or emptied – covers nothing of that kind; ids that are not ids are dropped
        Config part = launcher("{" + PLUS + ",\"plusSet\":{\"capes\":[],\"wings\":[\"angel\",\"Angel\",7,\"../x\"]}}");
        assertTrue(part.plusListed());
        assertFalse(part.plusCovers(Config.UNLOCKED_CAPES, "gold"));
        assertTrue(part.plusCovers(Cosmetics.WINGS, "angel"));
        assertFalse(part.plusCovers(Cosmetics.WINGS, "Angel"));
        assertFalse(part.plusCovers(Config.UNLOCKED_EMOTES, "wave"));
        assertFalse(part.plusCovers(Config.UNLOCKED_SKIES, "sky_space"));
        assertFalse(launcher("{\"plusSet\":{\"skies\":[\"sky_nope\",\"sky_space\"]}}").plusCovers(Config.UNLOCKED_SKIES, "sky_nope"), "an unknown sky");

        // covering says nothing about whether Hammer+ runs
        assertFalse(set.plusGives(false, Config.UNLOCKED_CAPES, "royal"));
        assertTrue(set.plusGives(true, Config.UNLOCKED_CAPES, "royal"));
        assertFalse(set.plusGives(true, Config.UNLOCKED_CAPES, "flame"));
    }

    @Test
    void capesFromTheSetOrOwned() throws Exception {
        assertEquals("royal", Capes.own(launcher("{" + PLUS + ",\"cape\":\"royal\",\"plusSet\":" + SET + "}"), true));
        assertNull(Capes.own(launcher("{" + PLUS + ",\"cape\":\"royal\",\"plusSet\":" + SET + "}"), false), "the set needs Hammer+ running");
        assertNull(Capes.own(launcher("{" + PLUS + ",\"cape\":\"flame\",\"plusSet\":" + SET + "}"), true), "a moving cape is not in the set");
        assertEquals("flame", Capes.own(launcher("{" + PLUS + ",\"cape\":\"flame\",\"plusSet\":" + SET + ",\"unlocked\":{\"capes\":[\"flame\"]}}"), true), "bought");
        assertEquals("flame", Capes.own(launcher("{\"cape\":\"flame\",\"plusSet\":" + SET + ",\"unlocked\":{\"capes\":[\"flame\"]}}"), false), "bought – no Hammer+ needed");
        assertEquals("flame", Capes.own(launcher("{" + PLUS + ",\"cape\":\"flame\"}"), true), "an older launcher: Hammer+ is every cape");
        // free capes stay free, whatever the set says
        assertEquals("ember", Capes.own(launcher("{\"cape\":\"ember\",\"plusSet\":{\"capes\":[]}}"), false));
        // an item cape is the player's own – the set never lists one
        String item = "\"cape\":\"item/abc123def456\"";
        assertNull(Capes.own(launcher("{" + PLUS + "," + item + ",\"plusSet\":" + SET + "}"), true));
        assertEquals("item/abc123def456", Capes.own(launcher("{" + PLUS + "," + item + ",\"plusSet\":" + SET + ",\"unlocked\":{\"capes\":[\"item/abc123def456\"]}}"), true));
        // the designer is Hammer+ itself, not one of its looks: a set does not take it away
        String design = "\"cape\":\"design\",\"capeDesign\":\"gradient-1b2a4a-ff9f43-hammer-ffd166-gold\"";
        assertTrue(Capes.own(launcher("{" + PLUS + "," + design + ",\"plusSet\":{\"capes\":[]}}"), true).startsWith(CapeDesign.PREFIX));
        assertNull(Capes.own(launcher("{" + design + ",\"plusSet\":" + SET + "}"), false));
        // bought in the Sklep for good: the design is worn without Hammer+ (one's own picture works the same way)
        assertTrue(Capes.own(launcher("{" + design + ",\"plusSet\":" + SET + ",\"unlocked\":{\"capes\":[\"design\"]}}"), false).startsWith(CapeDesign.PREFIX));
        assertNull(Capes.own(launcher("{" + design + ",\"plusSet\":" + SET + ",\"unlocked\":{\"capes\":[\"custom\"]}}"), false), "the other one was bought");
    }

    @Test
    void cosmeticsAndItemSkinsFromTheSetOrOwned() throws Exception {
        String worn = "\"cosmetics\":{\"wings\":\"angel\",\"halo\":true,\"haloStyle\":\"halofire\",\"hat\":\"viking\",\"pet\":\"fox\",\"trail\":\"rainbow\","
                + "\"sword\":\"sword_fire\",\"pickaxe\":\"pickaxe_cosmic\",\"bow\":\"bow_neon\"}";
        Config c = launcher("{" + PLUS + "," + worn + ",\"plusSet\":" + SET + "}");
        assertEquals(new Cosmetics.Look(null, "angel", "halofire", null, "fox", null), Cosmetics.own(c, true), "the viking hat and the rainbow trail are bought");
        assertTrue(Cosmetics.own(c, false).bare(), "nothing without Hammer+");
        assertEquals("sword_fire", ItemSkins.own(c, ItemSkins.SWORD, true));
        assertNull(ItemSkins.own(c, ItemSkins.PICKAXE, true), "the cosmic pickaxe is bought");
        assertEquals("bow_neon", ItemSkins.own(c, ItemSkins.BOW, true));
        assertNull(ItemSkins.own(c, ItemSkins.BOW, false));

        Config bought = launcher("{" + PLUS + "," + worn + ",\"plusSet\":" + SET + ",\"unlocked\":{\"hat\":[\"viking\"],\"trail\":[\"rainbow\"],\"pickaxe\":[\"pickaxe_cosmic\"]}}");
        assertEquals(new Cosmetics.Look(null, "angel", "halofire", "viking", "fox", "rainbow"), Cosmetics.own(bought, true));
        assertEquals(new Cosmetics.Look(null, null, null, "viking", null, "rainbow"), Cosmetics.own(bought, false), "what is bought stays without Hammer+");
        assertEquals("pickaxe_cosmic", ItemSkins.own(bought, ItemSkins.PICKAXE, false));

        // an older launcher: Hammer+ allows every one, as before
        Config old = launcher("{" + PLUS + "," + worn + "}");
        assertEquals(new Cosmetics.Look(null, "angel", "halofire", "viking", "fox", "rainbow"), Cosmetics.own(old, true));
        assertEquals("pickaxe_cosmic", ItemSkins.own(old, ItemSkins.PICKAXE, true));
    }

    @Test
    void emotesFromTheSetOrOwned() throws Exception {
        Config c = launcher("{" + PLUS + ",\"plusSet\":" + SET + ",\"unlocked\":{\"emotes\":[\"floss\"]}}");
        assertTrue(Emotes.allowed("nod", false, c), "free");
        assertTrue(Emotes.allowed("highfive", false, c), "the free duo emote");
        assertTrue(Emotes.allowed("wave", true, c));
        assertFalse(Emotes.allowed("wave", false, c));
        assertFalse(Emotes.allowed("robot", true, c), "bought in the shop, not in Hammer+");
        assertTrue(Emotes.allowed("floss", false, c), "bought");
        assertFalse(Emotes.allowed("hug", true, c), "the duo emotes are out of Hammer+ too");
        assertFalse(Emotes.allowed("duodance", true, c));
        assertTrue(Emotes.inPlus("wave", c));
        assertFalse(Emotes.inPlus("hug", c));

        Config old = launcher("{" + PLUS + "}");
        assertTrue(Emotes.allowed("robot", true, old), "an older launcher: every emote with Hammer+");
        assertTrue(Emotes.allowed("hug", true, old));
        assertTrue(Emotes.inPlus("hug", old));
        assertTrue(Emotes.allowed("wave", true, null));
        assertFalse(Emotes.allowed("wave", false, null));
    }

    @Test
    void theSetFollowsTheLauncherWhileTheGameRuns() throws Exception {
        Path d = dir("{" + PLUS + ",\"cape\":\"flame\"}");
        Config c = Config.load(d);
        assertEquals("flame", Capes.own(c, true), "an older file");
        Path file = d.resolve("hammerclient-launcher.json");
        Files.writeString(file, "{" + PLUS + ",\"cape\":\"flame\",\"plusSet\":" + SET + "}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 5000));
        assertTrue(c.reloadLook());
        assertNull(Capes.own(c, true), "the launcher says flame is not in Hammer+");
        Files.writeString(file, "{" + PLUS + ",\"cape\":\"flame\",\"plusSet\":" + SET.replace("\"crimson\"]", "\"crimson\",\"flame\"]") + "}");
        Files.setLastModifiedTime(file, java.nio.file.attribute.FileTime.fromMillis(Files.getLastModifiedTime(file).toMillis() + 10000));
        assertTrue(c.reloadLook());
        assertEquals("flame", Capes.own(c, true), "the owner put it in the set");
        // the set is the launcher's: never written into the player's own file
        c.save();
        assertFalse(Files.readString(d.resolve("hammerclient.json")).contains("plusSet"));
    }

    /** Titles cost młotki (or are earned) also with Hammer+, a season's thing is won: only "unlocked" gives them, whatever the set says. */
    @Test
    void titlesAndSeasonThingsAreNeverLent() throws Exception {
        String worn = "\"cape\":\"s1phoenix\",\"cosmetics\":{\"title\":\"title_pvpking\",\"sword\":\"sword_phoenix\"}";
        String wide = "\"plusSet\":{\"capes\":[\"s1phoenix\",\"gold\"],\"title\":[\"title_pvpking\"],\"sword\":[\"sword_phoenix\",\"sword_fire\"],\"emotes\":[\"s1forging\"],"
                + "\"entrance\":[\"entrance_s1rebirth\"],\"spray\":[\"spray_s1forge\"],\"wings\":[\"phoenix\",\"s1phoenix\"]}";
        for (String json : new String[] {"{" + PLUS + "," + worn + "}", "{" + PLUS + "," + worn + "," + wide + "}"}) {
            Config c = launcher(json);
            for (String[] never : new String[][] {{Styles.TITLE, "title_pvpking"}, {Config.UNLOCKED_CAPES, "s1phoenix"}, {ItemSkins.SWORD, "sword_phoenix"}, {Config.UNLOCKED_EMOTES, "s1forging"},
                    {Styles.ENTRANCE, "entrance_s1rebirth"}, {Styles.SPRAY, "spray_s1forge"}, {Cosmetics.WINGS, "s1phoenix"}}) {
                assertFalse(c.plusCovers(never[0], never[1]), json + " " + never[1]);
                assertFalse(c.mayUse(true, never[0], never[1]), json + " " + never[1]);
            }
            assertTrue(c.plusCovers(Cosmetics.WINGS, "phoenix"), "the Sklep's own phoenix wings are no season's");
            assertTrue(c.plusCovers(ItemSkins.SWORD, "sword_fire"));
            assertTrue(c.plusCovers(Config.UNLOCKED_CAPES, "gold"));
            assertNull(Styles.own(c, Styles.TITLE, true));
        }
        Config own = launcher("{" + worn + ",\"unlocked\":{\"title\":[\"title_pvpking\"],\"capes\":[\"s1phoenix\"],\"wings\":[\"s1phoenix\"],\"emotes\":[\"s1forging\"],\"sword\":[\"sword_phoenix\"]}}");
        assertEquals("title_pvpking", Styles.own(own, Styles.TITLE, false), "bought");
        for (String[] won : new String[][] {{Config.UNLOCKED_CAPES, "s1phoenix"}, {Cosmetics.WINGS, "s1phoenix"}, {Config.UNLOCKED_EMOTES, "s1forging"}, {ItemSkins.SWORD, "sword_phoenix"}}) {
            assertTrue(own.mayUse(false, won[0], won[1]), "won for good: " + won[1]);
        }
    }

    /** The website's list of season things (seasonthings.js) and what an id says here agree; nothing else counts as a season's. */
    @Test
    void anIdSaysItsSeason() throws Exception {
        String bot = Files.readString(Path.of("..", "..", "hammershop-bot", "src", "web", "seasonthings.js"));
        Matcher blocks = Pattern.compile("\\n  (\\d+): Object\\.freeze\\(\\{(.*?)\\n  \\}\\)", Pattern.DOTALL).matcher(bot);
        int things = 0, seasons = 0;
        while (blocks.find()) {
            int season = Integer.parseInt(blocks.group(1));
            seasons++;
            Matcher key = Pattern.compile("'([a-z]+)/([a-z0-9_]+)'").matcher(blocks.group(2));
            while (key.find()) {
                things++;
                assertEquals(season, Seasons.of(key.group(1), key.group(2)), key.group());
            }
            Matcher skin = Pattern.compile("skins\\('([a-z]+)'").matcher(blocks.group(2));
            assertTrue(skin.find());
            for (String slot : ItemSkins.SLOTS) if (!slot.equals(ItemSkins.ROD)) assertEquals(season, Seasons.of(slot, slot + "_" + skin.group(1)));
        }
        assertEquals(3, seasons);
        assertEquals(60, things, "twenty looks a season beside the six item skins");
        for (String k : websitesSet()) assertEquals(0, Seasons.of(k.substring(0, k.indexOf('/')), k.substring(k.indexOf('/') + 1)), k);
    }

    private static List<String> websitesSet() throws Exception {
        String bot = Files.readString(Path.of("..", "..", "hammershop-bot", "src", "web", "plusset.js"));
        Matcher block = Pattern.compile("DEFAULT_KEYS = Object\\.freeze\\(\\[(.*?)\\]\\)", Pattern.DOTALL).matcher(bot);
        assertTrue(block.find());
        Matcher key = Pattern.compile("'([a-z]+/[a-z0-9_]+)'").matcher(block.group(1));
        List<String> keys = new ArrayList<>();
        while (key.find()) keys.add(key.group(1));
        return keys;
    }

    /** The slot of the launcher's lists for the website's kind of a thing. */
    private static String slot(String kind) {
        return switch (kind) {
            case "cape" -> Config.UNLOCKED_CAPES;
            case "emote" -> Config.UNLOCKED_EMOTES;
            case "sky" -> Config.UNLOCKED_SKIES;
            default -> kind;
        };
    }

    /** Every id of the website's default set is one this client knows – a typo there would lock a look for good – and none of the shop's looks is missing. */
    @Test
    void theWebsitesDefaultSetIsKnownHere() throws Exception {
        List<String> keys = websitesSet();
        java.util.Map<String, StringBuilder> lists = new java.util.TreeMap<>();
        for (String k : keys) {
            String kind = k.substring(0, k.indexOf('/')), id = k.substring(k.indexOf('/') + 1);
            boolean known = switch (kind) {
                case "cape" -> Capes.known(id) && !Capes.FREE.contains(id);
                case "wings", "halo", "hat", "pet", "shirt", "pants", "shoes", "hands", "neck", "face", "back", "aura", "elytra", "boat", "horse" -> Cosmetics.valid(kind, id) != null;
                case "trail" -> Cosmetics.trail(id) != null;
                case "emote" -> Emotes.known(id) && !Emotes.free(id) && !Emotes.FREE_DUO.contains(id);
                case "sword", "pickaxe", "bow", "shield", "axe", "trident", "rod" -> ItemSkins.valid(kind, id) != null;
                case "entrance", "walk", "pose", "spray" -> Styles.valid(kind, id) != null && !Styles.FREE_SPRAYS.contains(id);
                default -> false; // no sky (Hammer+ gives every one by itself – SkyModule) and no title
            };
            assertTrue(known, k);
            StringBuilder list = lists.computeIfAbsent(slot(kind), x -> new StringBuilder());
            list.append(list.length() == 0 ? "" : ",").append('"').append(id).append('"');
        }
        assertTrue(keys.size() > 365, keys.size() + ": " + keys);
        for (Cosmetics.Item item : Cosmetics.items()) {
            if (item.season == 0 && !item.slot.equals("prop")) assertTrue(keys.contains(item.slot + "/" + item.id), item.slot + "/" + item.id + " – in hammershop-bot/src/web/plusset.js?");
        }
        for (String id : Cosmetics.elytras().keySet()) assertTrue(keys.contains("elytra/" + id), id);
        for (String id : ItemSkins.ids(ItemSkins.ROD)) assertTrue(keys.contains("rod/" + id), id);
        assertEquals(keys.size(), new java.util.HashSet<>(keys).size());

        // with it a running Hammer+ wears everything – and only while it runs
        StringBuilder json = new StringBuilder("{" + PLUS + ",\"plusSet\":{");
        for (java.util.Map.Entry<String, StringBuilder> e : lists.entrySet()) json.append(json.charAt(json.length() - 1) == '{' ? "" : ",").append('"').append(e.getKey()).append("\":[").append(e.getValue()).append(']');
        Config c = launcher(json.append("}}").toString());
        for (String k : keys) {
            String kind = k.substring(0, k.indexOf('/')), id = k.substring(k.indexOf('/') + 1);
            assertTrue(c.plusCovers(slot(kind), id), k);
            assertTrue(c.mayUse(true, slot(kind), id), k);
            assertFalse(c.mayUse(false, slot(kind), id), k);
        }
        // … nothing the shop lends is forgotten: every emote and graffiti the wheel marks says „Hammer+” now, never „Sklep”
        for (String id : Emotes.IDS) assertTrue(Emotes.free(id) || Seasons.of(Config.UNLOCKED_EMOTES, id) > 0 || Emotes.inPlus(id, c), id);
        for (String id : Emotes.DUO) assertTrue(Emotes.FREE_DUO.contains(id) || Emotes.inPlus(id, c), id);
        for (String id : Styles.SPRAYS) assertTrue(Styles.FREE_SPRAYS.contains(id) || Seasons.of(Styles.SPRAY, id) > 0 || c.plusCovers(Styles.SPRAY, id), id);
        for (String id : Styles.TITLES) assertEquals(Styles.PLUS_TITLES.contains(id), c.plusCovers(Styles.TITLE, id), id + ": only „Hammer+” comes with Hammer+");
    }
}
