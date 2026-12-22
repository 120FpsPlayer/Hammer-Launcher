package pl.hammershop.client.legacy;

import net.minecraft.client.gui.screen.Screen;
import org.lwjgl.input.Keyboard;
import org.lwjgl.input.Mouse;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.UiScreen;

/** A game screen of the old games (LWJGL 2) that shows one of our {@link UiScreen}s and passes the input on. */
public final class LegacyScreen extends Screen {
    public final UiScreen ui;
    private boolean opened;
    private boolean menuKeyArmed;
    private boolean menuKeyWasDown = true;

    public LegacyScreen(UiScreen ui) {
        this.ui = ui;
    }

    @Override
    public void init() {
        // held Backspace and arrows repeat in our text fields, as in the game's own
        Keyboard.enableRepeatEvents(true);
        if (!opened) {
            opened = true;
            ui.opened();
        }
    }

    @Override
    public void removed() {
        Keyboard.enableRepeatEvents(false);
        LegacyPlatform.INSTANCE.captureKey(null);
        ui.closed();
    }

    @Override
    public boolean shouldPauseGame() {
        return ui.pausesGame();
    }

    @Override
    public void render(int mouseX, int mouseY, float tickDelta) {
        // The panel key closes the panel again. Polled, because key events of a held key repeat.
        boolean down = LegacyPlatform.rawKeyDown("menu");
        if (LegacyPlatform.capturing() || LegacyPlatform.keysChanged) {
            LegacyPlatform.keysChanged = false;
            menuKeyArmed = false;
        } else if (!down) menuKeyArmed = true;
        else if (menuKeyArmed && !menuKeyWasDown && ui instanceof ModMenuScreen && !ui.state.typing()) {
            Hammer.back(ui);
            return;
        }
        menuKeyWasDown = down;
        LegacyPlatform.drawScreen(ui);
    }

    @Override
    public void handleMouse() {
        int wheel = Mouse.getEventDWheel();
        if (wheel != 0) Hammer.input().scroll(Math.signum(wheel));
        int button = Mouse.getEventButton();
        if (button < 0) return;
        if (Mouse.getEventButtonState()) {
            if (LegacyPlatform.capturing()) {
                LegacyPlatform.capturedMouse(button);
                return;
            }
            if (button <= 2) Hammer.input().mouseDown(button);
        } else if (button <= 2) {
            Hammer.input().mouseUp(button);
        }
    }

    @Override
    public void handleKeyboard() {
        int key = Keyboard.getEventKey();
        char c = Keyboard.getEventCharacter();
        if (Keyboard.getEventKeyState()) {
            if (LegacyPlatform.capturing()) {
                if (key != Keyboard.KEY_NONE) LegacyPlatform.captured(key);
                return; // the letter of that key must not land in a text field
            }
            int neutral = LegacyKeys.neutral(key);
            if (neutral == Input.KEY_ESCAPE) Hammer.escape(ui);
            else if (neutral >= 0) Hammer.input().key(neutral, (LegacyKeys.ctrl() ? Input.MOD_CTRL : 0) | (LegacyKeys.shift() ? Input.MOD_SHIFT : 0));
            // LWJGL 2 hands the typed character with the key press itself
            if (c >= ' ' && c != 127 && neutral != Input.KEY_ESCAPE) Hammer.input().typed(c);
        }
        // F11 (full screen), F2 (screenshot) and the like still work while our screen is open
        client.handleKeyInput();
    }
}
