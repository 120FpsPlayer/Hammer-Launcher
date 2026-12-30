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

    //#if MC < 1.17
    /** Matrix4f.load of 1.17: the 16 numbers column by column into the cells (m<row><column>). */
    private static void load(Matrix4f m, float[] c) {
        pl.hammershop.client.fabric.mixin.MatrixAccessor a = (pl.hammershop.client.fabric.mixin.MatrixAccessor) (Object) m;
        a.hammer$m00(c[0]);
        a.hammer$m10(c[1]);
        a.hammer$m20(c[2]);
        a.hammer$m30(c[3]);
        a.hammer$m01(c[4]);
        a.hammer$m11(c[5]);
        a.hammer$m21(c[6]);
        a.hammer$m31(c[7]);
        a.hammer$m02(c[8]);
        a.hammer$m12(c[9]);
        a.hammer$m22(c[10]);
        a.hammer$m32(c[11]);
        a.hammer$m03(c[12]);
        a.hammer$m13(c[13]);
        a.hammer$m23(c[14]);
        a.hammer$m33(c[15]);
    }
    //#endif

    /** Multiplies by a matrix given column by column. */
    public static void mul(PoseStack pose, float[] columns) {
        //#if MC >= 1.19.3
        mul(pose, M.set(columns));
        //#else
        //#if MC >= 1.17
        BUFFER.clear();
        BUFFER.put(columns, 0, 16).flip();
        M.load(BUFFER);
        //#else
        load(M, columns);
        //#endif
        PoseStack.Pose last = pose.last();
        last.pose().multiply(M);
        Matrix3f normal = new Matrix3f(M);
        if (normal.invert()) {
            normal.transpose();
            last.normal().mul(normal);
        }
        //#endif
    }

    /**
     * Everything drawn from here on stands a little nearer to the camera, on the straight line to it: the picture stays the same, only
     * what lies in one place no longer fights for it ({@link pl.hammershop.client.core.Cosmetics#LAYER}). The camera is where this space
     * begins, so its rows are simply made smaller (the direction of the faces is a matrix of its own and stays).
     */
    public static void nearer(PoseStack pose, float by) {
        if (by == 1) return;
        //#if MC >= 1.19.3
        pose.last().pose().scaleLocal(by);
        //#else
        pl.hammershop.client.fabric.mixin.MatrixAccessor a = (pl.hammershop.client.fabric.mixin.MatrixAccessor) (Object) pose.last().pose();
        a.hammer$m00(a.hammer$m00() * by);
        a.hammer$m01(a.hammer$m01() * by);
        a.hammer$m02(a.hammer$m02() * by);
        a.hammer$m03(a.hammer$m03() * by);
        a.hammer$m10(a.hammer$m10() * by);
        a.hammer$m11(a.hammer$m11() * by);
        a.hammer$m12(a.hammer$m12() * by);
        a.hammer$m13(a.hammer$m13() * by);
        a.hammer$m20(a.hammer$m20() * by);
        a.hammer$m21(a.hammer$m21() * by);
        a.hammer$m22(a.hammer$m22() * by);
        a.hammer$m23(a.hammer$m23() * by);
        //#endif
    }

    /**
     * On which side of this space's xy-plane the viewer is: 1 where z grows, -1 where it falls – 0 on a figure in a window (scaled
     * up many times), where the camera does not stand at the beginning of the outer space.
     */
    public static int side(PoseStack pose) {
        //#if MC >= 1.19.3
        org.joml.Matrix4f m = pose.last().pose();
        float x = m.m20(), y = m.m21(), z = m.m22(), away = x * m.m30() + y * m.m31() + z * m.m32();
        //#else
        pl.hammershop.client.fabric.mixin.MatrixAccessor a = (pl.hammershop.client.fabric.mixin.MatrixAccessor) (Object) pose.last().pose();
        float x = a.hammer$m02(), y = a.hammer$m12(), z = a.hammer$m22(), away = x * a.hammer$m03() + y * a.hammer$m13() + z * a.hammer$m23();
        //#endif
        return x * x + y * y + z * z > 64 ? 0 : away < 0 ? 1 : -1;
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

    /** Turns around the axis that looks out of the screen. */
    public static void rotateZ(PoseStack pose, float radians) {
        //#if MC >= 1.19.3
        mul(pose, M.identity().rotationZ(radians));
        //#else
        pose.mulPose(Vector3f.ZP.rotation(radians));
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
