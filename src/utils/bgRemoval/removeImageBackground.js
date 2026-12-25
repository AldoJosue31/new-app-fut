// IMG.LY 1.7 bundles its own configuration parser. Only pass binary content,
// never form values or document metadata as configuration.
export async function removeImageBackground(image) {
  if (!(image instanceof Blob) || !image.size || !image.type.startsWith("image/")) {
    throw new TypeError("Se requiere una imagen.");
  }
  const { removeBackground } = await import("@imgly/background-removal");
  return removeBackground(image);
}
