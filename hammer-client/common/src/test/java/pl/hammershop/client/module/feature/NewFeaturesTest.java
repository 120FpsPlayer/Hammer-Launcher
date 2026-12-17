package pl.hammershop.client.module.feature;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Wzmianki, Tryb streamera and Osobna głośność: the pure parts. */
class NewFeaturesTest {
    @Test
    void mentionsAndWords() {
        assertArrayEquals(new int[] {6, 11}, ChatTweaks.highlights("<Ala> Steve chodź", "Steve", List.of()));
        assertArrayEquals(new int[0], ChatTweaks.highlights("<Steve> hej Ala", "Steve", List.of("hej")), "your own message lights nothing up");
        assertArrayEquals(new int[0], ChatTweaks.highlights("<Ala> Steve123 hej", "Steve", List.of()), "whole words only");
        // a word finds its forms too ("event" → "eventu"), any letter case
        assertArrayEquals(new int[] {6, 11, 16, 22}, ChatTweaks.highlights("<Ala> Steve, na EVENTU", "steve", List.of("event")));
        assertArrayEquals(new int[0], ChatTweaks.highlights(null, "Steve", List.of("x")));
    }

    @Test
    void streamerHidesTheNickAndKnowsPrivateMessages() {
        assertEquals("<Ja> cześć, Ja!", StreamerMode.replaceNick("<Steve> cześć, steve!", "Steve", "Ja"));
        assertEquals("Steve123 zostaje", StreamerMode.replaceNick("Steve123 zostaje", "Steve", "Ja"));
        assertEquals("bez zmian", StreamerMode.replaceNick("bez zmian", "Steve", "Ja"));
        assertTrue(StreamerMode.privateMessage("Ala szepcze do Ciebie: hej", "commands.message.display.incoming"));
        assertTrue(StreamerMode.privateMessage("[Ala -> me] hej", null));
        assertTrue(StreamerMode.privateMessage("(Ala → Steve) hej", null));
        assertFalse(StreamerMode.privateMessage("<Ala> a -> b", null));
    }

    @Test
    void streamerModeNeverPrintsTheHiddenNickOnHammersOwnScreens() {
        // the „Twoja sesja” card: the nick – or, while it is hidden, the name picked for the stream, else no name at all
        assertEquals("Steve", StreamerMode.ownName("Steve", false, ""));
        assertEquals("Steve", StreamerMode.ownName(" Steve ", false, "Kowal"), "the picked name counts only while the nick is hidden");
        assertEquals("Kowal", StreamerMode.ownName("Steve", true, " Kowal "));
        assertEquals("", StreamerMode.ownName("Steve", true, ""), "nothing picked: no name");
        assertEquals("", StreamerMode.ownName("Steve", true, "   "));
        assertEquals("", StreamerMode.ownName("Steve", true, null));
        assertEquals("", StreamerMode.ownName(null, false, null));
        for (String alias : new String[] {"", "Kowal", null}) assertFalse(StreamerMode.ownName("Steve", true, alias).contains("Steve"), "never the nick");
    }

    @Test
    void soundsGoToTheirSlider() {
        assertEquals(Sounds.STEPS, Sounds.kind("block.stone.step", "block"));
        assertEquals(Sounds.EXPLOSIONS, Sounds.kind("entity.generic.explode", "block"));
        assertEquals(Sounds.RAIN, Sounds.kind("weather.rain", "weather"));
        assertEquals(Sounds.MUSIC, Sounds.kind("music.game", "music"));
        assertEquals(Sounds.PLAYERS, Sounds.kind("entity.player.hurt", "player"));
        assertEquals(Sounds.OTHER, Sounds.kind("block.chest.open", "block"));
        assertEquals(Sounds.OTHER, Sounds.kind(null, null));
        // the names of Minecraft 1.8
        assertEquals(Sounds.STEPS, Sounds.kind("step.grass", "block"));
        assertEquals(Sounds.EXPLOSIONS, Sounds.kind("random.explode", "block"));
        assertEquals(Sounds.RAIN, Sounds.kind("ambient.weather.rain", "weather"));
        assertEquals(Sounds.RAIN, Sounds.kind("ambient.weather.thunder", "weather"));
        assertEquals(Sounds.OTHER, Sounds.kind("random.click", "master"));
    }
}
