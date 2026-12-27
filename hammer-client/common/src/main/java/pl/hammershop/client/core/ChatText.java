package pl.hammershop.client.core;

import pl.hammershop.client.ui.Font;

import java.util.HashMap;
import java.util.Map;

/**
 * What friends write, in letters this font has: the launcher and phones send emoji, our letters are pictures made beforehand
 * ({@link Font}) – so the usual ones are written out (😂 → xD, ❤ → &lt;3), letters with marks we do not have lose the mark,
 * and what is left out says so when nothing else is there.
 */
public final class ChatText {
    private static final Map<Integer, String> EMOJI = new HashMap<>();

    static {
        put("xD", "😂🤣😆");
        put(":D", "😄😃😀😁😅🙂😊☺🤗");
        put(";)", "😉😜😝😛");
        put("<3", "😍🥰😘❤💛💚💙💜🧡🖤🤍💖💕💗💓💞♥");
        put("B)", "😎");
        put("hmm", "🤔🧐");
        put(":(", "😭😢😞😔🙁☹😟😿");
        put(">:(", "😡😠🤬😤");
        put(":O", "😱😮😲😳🤯");
        put("\\o/", "🥳🎉🎊🙌");
        put("zzz", "😴💤");
        put("+1", "👍");
        put("-1", "👎");
        put("o/", "👋✋🖐");
        put("pls", "🙏");
        put("gg", "👏🏆");
        put("x_x", "💀☠");
        put("o_o", "👀");
        put("ok", "👌✅✔");
        put("x", "❌✖");
        put("!!", "🔥‼💥");
        put("!", "❗❕");
        put("?", "❓❔");
        put("*", "⭐🌟✨💎");
        put("->", "➡");
    }

    private static void put(String text, String emoji) {
        emoji.codePoints().forEach(c -> EMOJI.put(c, text));
    }

    private ChatText() {
    }

    public static String readable(String text) {
        if (text == null || text.isEmpty() || Font.MEDIUM.covers(text.replace('\n', ' '))) return text == null ? "" : text;
        StringBuilder out = new StringBuilder(text.length());
        boolean dropped = false;
        int last = -1;
        for (int i = 0; i < text.length(); ) {
            int c = text.codePointAt(i);
            i += Character.charCount(c);
            if (c == '\n') {
                out.append('\n');
                last = -1;
                continue;
            }
            String word = EMOJI.get(c);
            if (word != null) {
                if (c == last) continue; // 😂😂😂 is one xD
                last = c;
                if (out.length() > 0 && !Character.isWhitespace(out.charAt(out.length() - 1))) out.append(' ');
                out.append(word);
                if (i < text.length() && !Character.isWhitespace(text.codePointAt(i)) && !EMOJI.containsKey(text.codePointAt(i))) out.append(' ');
                continue;
            }
            // what only changes the emoji before it: the skin's colour, joiners, the „as a picture” mark
            if (c == 0xFE0F || c == 0x200D || c >= 0x1F3FB && c <= 0x1F3FF) continue;
            last = -1;
            String one = new String(Character.toChars(c));
            if (Font.MEDIUM.covers(one)) {
                out.append(one);
                continue;
            }
            String plain = java.text.Normalizer.normalize(one, java.text.Normalizer.Form.NFKD).replaceAll("\\p{M}", "");
            if (!plain.isEmpty() && Font.MEDIUM.covers(plain)) out.append(plain);
            else if (Character.isLetterOrDigit(c)) out.append('?'); // another alphabet
            else dropped = true;
        }
        String s = out.toString().replaceAll(" {2,}", " ").trim();
        return s.isEmpty() && dropped ? "(emoji)" : s;
    }
}
