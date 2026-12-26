package pl.hammershop.client.core;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.preview.FakePlatform;

import java.nio.file.Path;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Our keys that another mod has as well step aside – once, and the chat says where they went. */
class SharedKeysTest {
    @TempDir
    Path dir;
    private FakePlatform platform;

    @BeforeEach
    void start() {
        platform = new FakePlatform(dir);
        Hammer.init(platform);
        SharedKeys.clear();
        platform.chat.clear();
    }

    @AfterEach
    void stop() {
        SharedKeys.clear();
    }

    @Test
    void everySharedKeyMovesOnceAndIsTold() {
        platform.sharedKeys.put("map", new String[] {"Mute Microphone", "M", "N", "Mapa świata"});
        platform.sharedKeys.put("photo", new String[] {"Secondary Zoom", "F6", "R", "Tryb foto"});
        platform.sharedKeys.put("menu", new String[] {"Quick Confirm", "Right Shift", "G", "Panel"});
        SharedKeys.tick(platform);
        assertEquals(1, platform.chat.size());
        assertEquals("Inne mody używają tych samych klawiszy, więc nasze mają teraz nowe – Mapa świata: [M] → [N], Tryb foto: [F6] → [R]. Zmienisz je w panelu Hammer: Ustawienia → Klawisze.", platform.chat.get(0));
        assertTrue(platform.sharedKeys.containsKey("menu"), "right Shift stays the panel's key");
        assertEquals(java.util.List.of("map", "photo"), Hammer.config().keysMoved);

        // the next game: what the player does with those keys is theirs, a key that was free before is looked at again
        SharedKeys.clear();
        platform.sharedKeys.put("map", new String[] {"Another", "M", "X", "Mapa świata"});
        platform.sharedKeys.put("todo", new String[] {"Macros", "K", "X", "Lista zadań"});
        SharedKeys.tick(platform);
        assertEquals(2, platform.chat.size());
        assertTrue(platform.chat.get(1).contains("Lista zadań: [K] → [X]") && !platform.chat.get(1).contains("Mapa"), platform.chat.get(1));
        SharedKeys.tick(platform);
        assertEquals(2, platform.chat.size(), "nothing more to say");
    }
}
