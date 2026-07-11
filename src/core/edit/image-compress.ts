/**
 * 图片压缩(浏览器 canvas 降采样 + 重编码)。用于"超大图 → 提示压缩"。
 * 把图片等比缩到最长边 ≤ maxDim,再以 JPEG quality 重编码;压完更大就退回原图。无浏览器环境直接返原图。
 */

/** 判定是否"超大图"(默认 > 1MB)。 */
export const OVERSIZE_BYTES = 1024 * 1024

function loadImageEl(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') { resolve(null); return }
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}
function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => resolve(String(fr.result))
    fr.onerror = () => reject(fr.error)
    fr.readAsDataURL(blob)
  })
}

/**
 * 压缩图片 blob:等比缩到最长边 ≤ `maxDim`(默认 1600),JPEG `quality`(默认 0.82)重编码。
 * 压完体积没变小(如本就很小 / 已是高压缩)→ 返回原 blob。任何异常 → 返回原 blob(不阻断插入)。
 */
export async function compressImageBlob(blob: Blob, maxDim = 1600, quality = 0.82): Promise<Blob> {
  try {
    if (typeof document === 'undefined') return blob
    const url = await blobToDataUrl(blob)
    const img = await loadImageEl(url)
    if (!img || !img.naturalWidth) return blob
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.max(1, Math.round(img.naturalWidth * scale))
    const h = Math.max(1, Math.round(img.naturalHeight * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return blob
    ctx.drawImage(img, 0, 0, w, h)
    const out: Blob | null = await new Promise((r) => canvas.toBlob((b) => r(b), 'image/jpeg', quality))
    return out && out.size < blob.size ? out : blob
  } catch {
    return blob
  }
}
