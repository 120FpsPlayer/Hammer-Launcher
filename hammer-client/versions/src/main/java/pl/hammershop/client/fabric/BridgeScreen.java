package pl.hammershop.client.fabric;

import com.mojang.blaze3d.platform.InputConstants;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.network.chat.Component;
import pl.hammershop.client.Hammer;
import pl.hammershop.client.screens.ModMenuScreen;
import pl.hammershop.client.ui.Input;
import pl.hammershop.client.ui.UiScreen;
//#if MC >= 1.21.9
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
//#endif

/** A game screen that shows one of our {@link UiScreen}s and passes the input on. */
public final class BridgeScreen extends Screen {
    public final UiScreen ui;
    private boolean opened;
    private boolean menuKeyArmed;
    private boolean menuKeyWasDown = true;
    /** The game was told that a text field of ours has the keyboard. */
    private boolean textInput;
    /** A key press just went to a key being changed – the letter it types must not land in a text field. */
    private boolean swallowChar;

    public BridgeScreen(UiScreen ui) {
        super(Component.literal("Hammer Client"));
        this.ui = ui;
    }

    @Override
    protected void init() {
        if (!opened) {
            opened = true;
            ui.opened();
        }
    }

    @Override
    public void removed() {
        FabricPlatform.INSTANCE.captureKey(null);
        textInput(false);
        ui.closed();
    }

    /**
     * Since 26.3 (SDL) the game delivers typed characters only while a text field says it has the keyboard – as the
     * game's own edit boxes do. Ours tell it whenever one of them gets or loses the keyboard.
     */
    private void textInput(boolean on) {
        if (on == textInput) return;
        textInput = on;
        //#if MC >= 26.3
        Minecraft.getInstance().onTextInputFocusChange(this, on);
        //#endif
    }

    @Override
    public boolean isPauseScreen() {
        return ui.pausesGame();
    }

    @Override
    public boolean shouldCloseOnEsc() {
        return false; // Esc goes through Hammer.escape (popups close first)
    }

    @Override
    public void onClose() {
        Hammer.back(ui);
    }

    // ───────────── drawing ─────────────

    private void draw(GuiGraphicsExtractor g) {
        // The panel key closes the panel again. Polled, because key events of a held key repeat.
        boolean down = FabricPlatform.rawKeyDown("menu");
        swallowChar = false;
        // while a key is being changed, and right after, a press is not the panel key (it may have just become it)
        if (FabricPlatform.capturing() || FabricPlatform.keysChanged) {
            FabricPlatform.keysChanged = false;
            menuKeyArmed = false;
        } else if (!down) menuKeyArmed = true;
        else if (menuKeyArmed && !menuKeyWasDown && ui instanceof ModMenuScreen && !ui.state.typing()) {
            Hammer.back(ui);
            return;
        }
        menuKeyWasDown = down;
        FabricPlatform.drawScreen(g, ui);
        textInput(ui.state.typing());
    }

    private void background(GuiGraphicsExtractor g, float partialTick) {
        if (Minecraft.getInstance().level == null || !ui.blursWorld()) return;
        //#if MC >= 26.1
        extractBlurredBackground(g);
        //#elif MC >= 1.21.6
        renderBlurredBackground(g);
        //#elif MC >= 1.21.2
        renderBlurredBackground();
        //#elif MC >= 1.20.5
        renderBlurredBackground(partialTick);
        //#endif
        // (before 1.20.5 the game had no blur: the world stays sharp behind our screen)
    }

    //#if MC >= 26.4
    // 26.4 passes only the graphics; the mouse comes from Hammer.input() and the partial tick is not needed here.
    @Override
    public void extractRenderState(GuiGraphicsExtractor g) {
        draw(g);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g) {
        background(g, 0F);
    }
    //#elif MC >= 26.1
    @Override
    public void extractRenderState(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        draw(g);
    }

    @Override
    public void extractBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        background(g, partialTick);
    }
    //#else
    @Override
    public void render(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        //#if MC < 1.21.6
        background(g, partialTick); // newer versions call renderBackground themselves
        //#endif
        draw(g);
    }

    //#if MC >= 1.20.2
    @Override
    public void renderBackground(GuiGraphicsExtractor g, int mouseX, int mouseY, float partialTick) {
        //#if MC >= 1.21.6
        background(g, partialTick);
        //#endif
    }
    //#endif
    //#endif

    // ───────────── input ─────────────

    // Key and button numbers differ between game versions (26.3 uses SDL numbering), so they are translated to
    // the fixed codes of our UI through the game's own constants.
    private static int neutralKey(int key) {
        if (key == InputConstants.KEY_ESCAPE) return Input.KEY_ESCAPE;
        if (key == InputConstants.KEY_RETURN || key == InputConstants.KEY_NUMPADENTER) return Input.KEY_ENTER;
        if (key == InputConstants.KEY_BACKSPACE) return Input.KEY_BACKSPACE;
        if (key == InputConstants.KEY_DELETE) return Input.KEY_DELETE;
        if (key == InputConstants.KEY_A) return Input.KEY_A;
        if (key == InputConstants.KEY_V) return Input.KEY_V;
        if (key == InputConstants.KEY_Q) return Input.KEY_Q;
        if (key == InputConstants.KEY_E) return Input.KEY_E;
        if (key == InputConstants.KEY_LEFT) return Input.KEY_LEFT;
        if (key == InputConstants.KEY_RIGHT) return Input.KEY_RIGHT;
        if (key == InputConstants.KEY_UP) return Input.KEY_UP;
        if (key == InputConstants.KEY_DOWN) return Input.KEY_DOWN;
        if (key == InputConstants.KEY_G) return Input.KEY_G;
        if (key == InputConstants.KEY_Y) return Input.KEY_Y;
        if (key == InputConstants.KEY_Z) return Input.KEY_Z;
        if (key == InputConstants.KEY_TAB) return Input.KEY_TAB;
        if (key == InputConstants.KEY_F5) return Input.KEY_F5;
        if (key >= InputConstants.KEY_1 && key <= InputConstants.KEY_9) return Input.KEY_1 + (key - InputConstants.KEY_1);
        if (key >= InputConstants.KEY_NUMPAD1 && key <= InputConstants.KEY_NUMPAD9) return Input.KEY_PAD_1 + (key - InputConstants.KEY_NUMPAD1);
        return -1;
    }

    /** Shift in the game's key events (the game's own constant has a name only from 26.3 on). */
    //#if MC >= 26.3
    private static final int MOD_SHIFT = InputConstants.MOD_SHIFT;
    //#else
    private static final int MOD_SHIFT = 1; // GLFW_MOD_SHIFT
    //#endif

    private static int neutralButton(int button) {
        if (button == InputConstants.MOUSE_BUTTON_LEFT) return 0;
        if (button == InputConstants.MOUSE_BUTTON_RIGHT) return 1;
        if (button == InputConstants.MOUSE_BUTTON_MIDDLE) return 2;
        return -1;
    }

    /** The press goes to a key being changed (true) instead of our UI. */
    private boolean capture(int gameKey, InputConstants.Key key) {
        if (!FabricPlatform.capturing()) return false;
        FabricPlatform.captured(gameKey, key);
        swallowChar = true;
        return true;
    }

    private boolean captureMouse(int button) {
        if (!FabricPlatform.capturing()) return false;
        FabricPlatform.capturedMouse(button);
        return true;
    }

    private boolean key(int gameKey, int gameMods) {
        int key = neutralKey(gameKey);
        if (key == Input.KEY_ESCAPE) Hammer.escape(ui);
        else if (key >= 0) Hammer.input().key(key, ((gameMods & InputConstants.MOD_CONTROL) != 0 ? Input.MOD_CTRL : 0) | ((gameMods & MOD_SHIFT) != 0 ? Input.MOD_SHIFT : 0));
        return true;
    }

    //#if MC >= 1.21.9
    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        if (captureMouse(event.button())) return true;
        Hammer.input().mouseDown(neutralButton(event.button()));
        return true;
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        Hammer.input().mouseUp(neutralButton(event.button()));
        return true;
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (capture(event.key(), InputConstants.getKey(event))) return true;
        return key(event.key(), event.modifiers());
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (!swallowChar) Hammer.input().typed(event.codepoint());
        return true;
    }
    //#else
    @Override
    public boolean mouseClicked(double x, double y, int button) {
        if (captureMouse(button)) return true;
        Hammer.input().mouseDown(neutralButton(button));
        return true;
    }

    @Override
    public boolean mouseReleased(double x, double y, int button) {
        Hammer.input().mouseUp(neutralButton(button));
        return true;
    }

    @Override
    public boolean keyPressed(int key, int scanCode, int mods) {
        if (capture(key, InputConstants.getKey(key, scanCode))) return true;
        return key(key, mods);
    }

    @Override
    public boolean charTyped(char c, int mods) {
        if (!swallowChar) Hammer.input().typed(c);
        return true;
    }
    //#endif

    //#if MC >= 1.20.2
    @Override
    public boolean mouseScrolled(double x, double y, double scrollX, double scrollY) {
        Hammer.input().scroll(scrollY);
        return true;
    }
    //#else
    @Override
    public boolean mouseScrolled(double x, double y, double scroll) {
        Hammer.input().scroll(scroll);
        return true;
    }
    //#endif
}
