package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
//#if MC >= 1.19.3
import org.joml.Matrix3f;
import org.joml.Matrix4f;
//#else
import com.mojang.math.Matrix3f;
import com.mojang.math.Matrix4f;
import com.mojang.math.Vector3f;

import java.nio.FloatBuffer;
//#endif

/**
 * PoseStack.mulPose(Matrix4f) for game versions before 1.20.5, which multiply only the position by a matrix: the
 * normals are turned too, so the lighting follows the model. Matrices come as 16 floats, column by column (as
 * JOML's set(float[]) reads them), so the same code also runs before 1.19.3, when the game had its own math classes.
 * Only used on the render thread.
 */
public final class Poses {
    private static final Matrix4f M = new Matrix4f();
    //#if MC >= 1.19.3
    private static final Matrix3f NORMAL = new Matrix3f();
    //#else
    private static final FloatBuffer BUFFER = FloatBuffer.allocate(16);
    //#endif

    private Poses() {
    }

    /** Multiplies by a matrix given column by column. */
    public static void mul(PoseStack pose, float[] columns) {
        //#if MC >= 1.19.3
        mul(pose, M.set(columns));
        //#else
        BUFFER.clear();
        BUFFER.put(columns, 0, 16).flip();
        M.load(BUFFER);
        PoseStack.Pose last = pose.last();
        last.pose().multiply(M);
        Matrix3f normal = new Matrix3f(M);
        if (normal.invert()) {
            normal.transpose();
            last.normal().mul(normal);
        }
        //#endif
    }

    /** Turns around the vertical axis. */
    public static void rotateY(PoseStack pose, float radians) {
        //#if MC >= 1.19.3
        mul(pose, M.identity().rotationY(radians));
        //#else
        pose.mulPose(Vector3f.YP.rotation(radians));
        //#endif
    }

    /** Turns around the x axis. */
    public static void rotateX(PoseStack pose, float radians) {
        //#if MC >= 1.19.3
        mul(pose, M.identity().rotationX(radians));
        //#else
        pose.mulPose(Vector3f.XP.rotation(radians));
        //#endif
    }

    //#if MC >= 1.19.3
    public static void mul(PoseStack pose, Matrix4f m) {
        PoseStack.Pose last = pose.last();
        last.pose().mul(m);
        last.normal().mul(NORMAL.set(m).invert().transpose());
    }
    //#endif
}
