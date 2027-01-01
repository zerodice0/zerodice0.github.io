'use strict';
// 큰 그림을 받아 풀고 가로 띠로 잘라 넘긴다. 화면을 그리는 쪽이 멈칫하지 않게 하는 일꾼이다.
const kept = new Map();
/** 통신이 잠깐 끊긴 것은 기다렸다가 다시 받는다. */
async function grab(file) {
  for (let left = 3; ; ) {
    try {
      const res = await fetch(file);
      if (!res.ok) throw new Error(file + ' ' + res.status);
      return await res.blob();
    } catch (err) {
      if (!--left) throw err;
      await new Promise((go) => setTimeout(go, 1200));
    }
  }
}
const blob = (file) => {
  if (!kept.has(file)) kept.set(file, grab(file));
  return kept.get(file);
};
onmessage = async ({ data }) => {
  const { id, file, strips, scale = 1 } = data;
  try {
    const source = await blob(file);
    if (!strips) return postMessage({ id, size: source.size });
    let whole = await createImageBitmap(source);
    if (scale < 1) {
      const small = await createImageBitmap(whole, { resizeWidth: Math.round(whole.width * scale), resizeHeight: Math.round(whole.height * scale), resizeQuality: 'medium' });
      whole.close();
      whole = small;
    }
    const { width, height } = whole, parts = Math.max(strips, Math.ceil(width * height / 270000)), step = Math.ceil(height / parts);
    const cut = await Promise.all(Array.from({ length: Math.ceil(height / step) }, (_, i) =>
      createImageBitmap(whole, 0, i * step, width, Math.min(step, height - i * step))));
    whole.close();
    postMessage({ id, width, height, step, cut }, cut);
  } catch (err) {
    kept.delete(file);
    postMessage({ id, error: String(err) });
  }
};
