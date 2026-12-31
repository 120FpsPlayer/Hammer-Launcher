package pl.hammershop.client.legacy;

import org.lwjgl.input.Keyboard;
import pl.hammershop.client.api.Keys;
import pl.hammershop.client.ui.Input;

/** The old games read the keyboard through LWJGL 2, whose key numbers differ from the GLFW ones the shared code uses. */
final class LegacyKeys {
    private LegacyKeys() {
    }

    /** The default key of one of our bindings, as LWJGL 2 numbers it (0 = no key). */
    static int defaultKey(Keys k) {
        return switch (k) {
            case MENU -> Keyboard.KEY_RSHIFT;
            case ZOOM -> Keyboard.KEY_C;
            case FREELOOK -> Keyboard.KEY_LMENU;
            case WAYPOINTS -> Keyboard.KEY_B;
            case EMOTES -> Keyboard.KEY_H;
            case AUTOWALK -> Keyboard.KEY_Y;
            case MAP -> Keyboard.KEY_M;
            case PHOTO -> Keyboard.KEY_F6;
            case SESSION -> Keyboard.KEY_J;
            case TODO -> Keyboard.KEY_K;
            case CHAT -> Keyboard.KEY_N;
            case PING -> Keyboard.KEY_X;
            case CLIP -> Keyboard.KEY_F8;
            case MEASURE -> Keyboard.KEY_I;
            case REPLAY -> Keyboard.KEY_F9;
            case PLAN_UP -> Keyboard.KEY_PRIOR;
            case PLAN_DOWN -> Keyboard.KEY_NEXT;
            case MUSIC_PLAY -> Keyboard.KEY_PERIOD;
            case MUSIC_NEXT -> Keyboard.KEY_RIGHT;
            case MUSIC_PREVIOUS -> Keyboard.KEY_LEFT;
            case MUSIC_LOUDER -> Keyboard.KEY_UP;
            case MUSIC_QUIETER -> Keyboard.KEY_DOWN;
            case DUO -> Keyboard.KEY_U;
            case REACTIONS -> Keyboard.KEY_Z;
            default -> Keyboard.KEY_NONE;
        };
    }

    /** A key of the game (LWJGL 2) as our UI knows it, or -1 when the UI has no use for it. */
    static int neutral(int key) {
        switch (key) {
            case Keyboard.KEY_ESCAPE:
                return Input.KEY_ESCAPE;
            case Keyboard.KEY_RETURN:
            case Keyboard.KEY_NUMPADENTER:
                return Input.KEY_ENTER;
            case Keyboard.KEY_BACK:
                return Input.KEY_BACKSPACE;
            case Keyboard.KEY_DELETE:
                return Input.KEY_DELETE;
            case Keyboard.KEY_A:
                return Input.KEY_A;
            case Keyboard.KEY_V:
                return Input.KEY_V;
            case Keyboard.KEY_Q:
                return Input.KEY_Q;
            case Keyboard.KEY_E:
                return Input.KEY_E;
            case Keyboard.KEY_LEFT:
                return Input.KEY_LEFT;
            case Keyboard.KEY_RIGHT:
                return Input.KEY_RIGHT;
            case Keyboard.KEY_UP:
                return Input.KEY_UP;
            case Keyboard.KEY_DOWN:
                return Input.KEY_DOWN;
            case Keyboard.KEY_G:
                return Input.KEY_G;
            case Keyboard.KEY_Y:
                return Input.KEY_Y;
            case Keyboard.KEY_Z:
                return Input.KEY_Z;
            case Keyboard.KEY_NUMPAD1:
                return Input.KEY_PAD_1;
            case Keyboard.KEY_NUMPAD2:
                return Input.KEY_PAD_1 + 1;
            case Keyboard.KEY_NUMPAD3:
                return Input.KEY_PAD_1 + 2;
            case Keyboard.KEY_NUMPAD4:
                return Input.KEY_PAD_1 + 3;
            case Keyboard.KEY_NUMPAD5:
                return Input.KEY_PAD_1 + 4;
            case Keyboard.KEY_NUMPAD6:
                return Input.KEY_PAD_1 + 5;
            case Keyboard.KEY_NUMPAD7:
                return Input.KEY_PAD_1 + 6;
            case Keyboard.KEY_NUMPAD8:
                return Input.KEY_PAD_1 + 7;
            case Keyboard.KEY_NUMPAD9:
                return Input.KEY_PAD_1 + 8;
            default:
                // KEY_1 … KEY_9 are 2 … 10 in LWJGL 2
                if (key >= Keyboard.KEY_1 && key <= Keyboard.KEY_9) return Input.KEY_1 + (key - Keyboard.KEY_1);
                return -1;
        }
    }

    /** A Ctrl key is held. */
    static boolean shift() {
        return Keyboard.isKeyDown(Keyboard.KEY_LSHIFT) || Keyboard.isKeyDown(Keyboard.KEY_RSHIFT);
    }

    static boolean ctrl() {
        return Keyboard.isKeyDown(Keyboard.KEY_LCONTROL) || Keyboard.isKeyDown(Keyboard.KEY_RCONTROL)
            || Keyboard.isKeyDown(Keyboard.KEY_LMETA) || Keyboard.isKeyDown(Keyboard.KEY_RMETA);
    }

    /** Is the key or mouse button of a binding code (keys > 0, mouse buttons -100 + n) physically held? */
    static boolean down(int code) {
        if (code == 0) return false;
        try {
            if (code < 0) return code + 100 >= 0 && org.lwjgl.input.Mouse.isButtonDown(code + 100);
            return code < 256 && Keyboard.isKeyDown(code);
        } catch (RuntimeException | LinkageError e) {
            return false;
        }
    }
}
