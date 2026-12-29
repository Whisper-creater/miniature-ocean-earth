// A busy WebGL tab may delay HTMLCanvasElement.toBlob until the next idle
// period. Encode the captured frame away from the animation loop.
self.onmessage = async ({ data: { rgba, width, height } }) => {
  try {
    // WebGL's origin is at the bottom of the frame.
    const bitmap = await createImageBitmap(new ImageData(rgba, width, height), { imageOrientation: "flipY" });
    const frame = new OffscreenCanvas(width, height);
    frame.getContext("2d", { alpha: false }).drawImage(bitmap, 0, 0);
    bitmap.close();
    self.postMessage(await frame.convertToBlob({ type: "image/jpeg", quality: 0.95 }));
  } catch {
    self.postMessage(null);
  }
};
