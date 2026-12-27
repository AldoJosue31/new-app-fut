import { isBackgroundRemovalCancelledError } from "./onnxMatting.js";

export const removePersonBackground = async (imageFile, options = {}) => {
    try {
        const { removeImageBackground } = await import("./removeImageBackground.js");
        // Motor ONNX local en Web Worker sin Zod ni envío de imágenes a terceros
        const blob = await removeImageBackground(imageFile, options);

        return {
            file: new File([blob], `jugador-sinfondo-${imageFile.name.replace(/\.[^/.]+$/, "")}.png`, { type: "image/png" }),
            preview: URL.createObjectURL(blob)
        };
    } catch (error) {
        if (isBackgroundRemovalCancelledError(error)) {
            throw error;
        }
        throw new Error("Error en el motor de jugadores: " + error.message);
    }
};
