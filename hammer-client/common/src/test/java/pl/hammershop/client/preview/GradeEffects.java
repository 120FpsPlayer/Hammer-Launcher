package pl.hammershop.client.preview;

import pl.hammershop.client.core.ColorGrade;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;

/**
 * Writes the post effect files of „Filtr kolorów” – one per look and strength – from {@link ColorGrade#json}:
 * <pre>./gradlew :common:gradeEffects</pre> (versions/src/main/resources/assets/hammerclient/post_effect/grade_*.json).
 * A test keeps the files equal to the code.
 */
public final class GradeEffects {
    private GradeEffects() {
    }

    public static void main(String[] args) throws IOException {
        File dir = new File(args[0]);
        dir.mkdirs();
        File[] old = dir.listFiles((d, name) -> (name.startsWith("grade_") || name.startsWith("saturation_")) && name.endsWith(".json"));
        if (old != null) for (File f : old) Files.delete(f.toPath());
        int n = 0;
        for (int filter = 0; filter < ColorGrade.FILTERS.length; filter++) {
            for (int step = 1; step <= ColorGrade.STEPS; step++, n++) {
                Files.writeString(new File(dir, ColorGrade.effect(filter, step) + ".json").toPath(), ColorGrade.json(filter, step), StandardCharsets.UTF_8);
            }
        }
        for (int percent = 0; percent <= ColorGrade.SAT_MAX; percent += ColorGrade.SAT_STEP) {
            if (percent == 100) continue; // the picture as it is
            Files.writeString(new File(dir, ColorGrade.satEffect(percent) + ".json").toPath(), ColorGrade.json(ColorGrade.saturation(percent)), StandardCharsets.UTF_8);
            n++;
        }
        System.out.println(n + " effects: " + dir);
    }
}
