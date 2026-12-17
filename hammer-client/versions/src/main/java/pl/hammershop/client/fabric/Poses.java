package pl.hammershop.client.fabric;

import com.mojang.blaze3d.vertex.PoseStack;
import org.joml.Matrix3f;
import org.joml.Matrix4f;

/**
 * PoseStack.mulPose(Matrix4f) for game versions before 1.20.5, which multiply only the position by a matrix: the
 * normals are turned too, so the lighting follows the model (versions/renames.txt points here).
 */
public final class Poses {
    private static final Matrix3f NORMAL = new Matrix3f();

    private Poses() {
    }

    public static void mul(PoseStack pose, Matrix4f m) {
        PoseStack.Pose last = pose.last();
        last.pose().mul(m);
        last.normal().mul(NORMAL.set(m).invert().transpose());
    }
}
