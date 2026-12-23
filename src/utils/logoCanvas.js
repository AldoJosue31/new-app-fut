const TRANSPARENT_ALPHA_THRESHOLD = 12;

const hexToRgb = (hex) => {
  const normalized = hex.replace("#", "");
  const value = normalized.length === 3
    ? normalized.split("").map((char) => char + char).join("")
    : normalized;
  const intValue = parseInt(value, 16);

  if (Number.isNaN(intValue)) return { r: 255, g: 255, b: 255 };

  return {
    r: (intValue >> 16) & 255,
    g: (intValue >> 8) & 255,
    b: intValue & 255,
  };
};

export const fillClosedTransparentAreas = (ctx, size, fillColor) => {
  const imageData = ctx.getImageData(0, 0, size, size);
  const { data } = imageData;
  const totalPixels = size * size;
  const visited = new Uint8Array(totalPixels);
  const queue = new Uint32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const isTransparent = (index) => data[index * 4 + 3] <= TRANSPARENT_ALPHA_THRESHOLD;
  const enqueue = (index) => {
    if (visited[index] || !isTransparent(index)) return;
    visited[index] = 1;
    queue[tail] = index;
    tail += 1;
  };

  for (let x = 0; x < size; x += 1) {
    enqueue(x);
    enqueue((size - 1) * size + x);
  }

  for (let y = 0; y < size; y += 1) {
    enqueue(y * size);
    enqueue(y * size + size - 1);
  }

  while (head < tail) {
    const index = queue[head];
    head += 1;

    const x = index % size;
    const y = Math.floor(index / size);

    if (x > 0) enqueue(index - 1);
    if (x < size - 1) enqueue(index + 1);
    if (y > 0) enqueue(index - size);
    if (y < size - 1) enqueue(index + size);
  }

  const { r, g, b } = hexToRgb(fillColor);

  for (let index = 0; index < totalPixels; index += 1) {
    if (!isTransparent(index) || visited[index]) continue;

    const pixelIndex = index * 4;
    data[pixelIndex] = r;
    data[pixelIndex + 1] = g;
    data[pixelIndex + 2] = b;
    data[pixelIndex + 3] = 255;
  }

  ctx.putImageData(imageData, 0, 0);
};

export const drawLogoBorder = (ctx, size, color, shape, borderWidth) => {
  const imageData = ctx.getImageData(0, 0, size, size);
  const { data } = imageData;
  let hasTransparency = false;
  for (let alpha = 3; alpha < data.length; alpha += 4) {
    if (data[alpha] > TRANSPARENT_ALPHA_THRESHOLD) continue;
    hasTransparency = true;
    break;
  }

  if (!hasTransparency) {
    const inset = borderWidth / 2;
    ctx.strokeStyle = color;
    ctx.lineWidth = borderWidth;
    if (shape === "circle") {
      ctx.beginPath();
      ctx.arc(size / 2, size / 2, size / 2 - inset, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.strokeRect(inset, inset, size - 2 * inset, size - 2 * inset);
    }
    return;
  }

  // Pad the distance map so neighbors outside the crop stay infinitely far away.
  const stride = size + 2;
  const distances = new Float32Array(stride * stride).fill(Infinity);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const alpha = data[(y * size + x) * 4 + 3];
      if (alpha > TRANSPARENT_ALPHA_THRESHOLD) distances[(y + 1) * stride + x + 1] = 0;
    }
  }

  // Scan in both directions to measure distance to the nearest visible pixel.
  for (const direction of [1, -1]) {
    const start = direction === 1 ? 1 : size;
    const end = direction === 1 ? size + 1 : 0;
    const rowStep = direction * stride;
    for (let y = start; y !== end; y += direction) {
      for (let x = start; x !== end; x += direction) {
        const index = y * stride + x;
        if (distances[index] === 0) continue;
        const neighborRow = index - rowStep;
        distances[index] = Math.min(
          distances[index],
          distances[index - direction] + 1,
          distances[neighborRow] + 1,
          distances[neighborRow - 1] + Math.SQRT2,
          distances[neighborRow + 1] + Math.SQRT2,
        );
      }
    }
  }

  const { r, g, b } = hexToRgb(color);
  const outerEdge = borderWidth + 1;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const distance = distances[(y + 1) * stride + x + 1];
      if (distance === 0 || distance >= outerEdge) continue;

      const pixel = (y * size + x) * 4;
      data[pixel] = r;
      data[pixel + 1] = g;
      data[pixel + 2] = b;
      data[pixel + 3] = 255 * Math.min(1, outerEdge - distance);
    }
  }
  ctx.putImageData(imageData, 0, 0);
};

