export const removePersonBackground = async (imageFile) => {
    try {
        const { removeImageBackground } = await import("./removeImageBackground.js");
        // Motor ONNX local sin Zod ni envío de imágenes a terceros
        const blob = await removeImageBackground(imageFile);
        
        return {
            file: new File([blob], `jugador-sinfondo-${imageFile.name.replace(/\.[^/.]+$/, "")}.png`, { type: "image/png" }),
            preview: URL.createObjectURL(blob)
        };
    } catch (error) {
        throw new Error("Error en el motor de jugadores: " + error.message);
    }
};
