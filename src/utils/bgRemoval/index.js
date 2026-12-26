import "client-only";

export const removeBackground = async (imageFile, type = 'person', options = {}) => {
  if (type === 'logo') {
    const { removeLogoBackground } = await import("./logoEngine");
    return removeLogoBackground(imageFile, options);
  }

  const { removePersonBackground } = await import("./personEngine");
  return removePersonBackground(imageFile, options);
};
