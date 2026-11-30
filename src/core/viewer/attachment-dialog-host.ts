import type { EmbeddedAttachment } from '../model/types'
import { downloadBlob } from '../export/raster'

/** Browser-only UI. An attachment is never passed to the OS as an OLE object. */
export class AttachmentDialogHost {
  private cleanup?: () => void

  open(attachment: EmbeddedAttachment): void {
    this.dispose()
    const blob = new Blob([attachment.bytes as BlobPart], { type: attachment.mime })
    const preview = attachment.mime === 'application/pdf' && navigator.pdfViewerEnabled !== false
    const dialog = document.createElement('dialog')
    dialog.className = 'ooxml-attachment-dialog'
    dialog.setAttribute('aria-label', attachment.fileName)
    dialog.style.cssText = 'box-sizing:border-box;width:min(92vw,440px);max-height:90vh;padding:0;border:1px solid #d3d8dc;border-radius:8px;background:#fff;color:#20252a;font:14px/1.4 system-ui,sans-serif;'
      + (preview ? 'width:min(94vw,1000px);' : '')

    const header = document.createElement('div')
    header.style.cssText = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 12px;border-bottom:1px solid #e2e4e7;'
    const title = document.createElement('strong')
    title.textContent = attachment.fileName
    title.style.cssText = 'flex:1 1 180px;min-width:0;overflow-wrap:anywhere;'
    const button = (label: string, action: () => void) => {
      const el = document.createElement('button')
      el.type = 'button'
      el.textContent = label
      el.style.cssText = 'padding:5px 10px;border:1px solid #d3d8dc;border-radius:4px;background:#fff;color:#20252a;font:inherit;cursor:pointer;'
      el.addEventListener('click', action)
      return el
    }
    const download = button('下载附件', () => downloadBlob(blob, attachment.fileName))
    download.style.color = '#137548'
    const closeButton = button('关闭', () => dialog.close())
    header.append(title, download, closeButton)
    dialog.append(header)

    let url: string | undefined
    if (preview) {
      url = URL.createObjectURL(blob)
      const frame = document.createElement('iframe')
      frame.title = attachment.fileName
      frame.src = url
      frame.style.cssText = 'display:block;width:100%;height:72vh;height:72dvh;border:0;background:#f5f6f7;'
      dialog.append(frame)
    }
    const close = () => {
      if (this.cleanup === close) this.cleanup = undefined
      dialog.remove()
      if (url) { URL.revokeObjectURL(url); url = undefined }
    }
    dialog.addEventListener('close', close, { once: true })
    this.cleanup = close
    document.body.append(dialog)
    dialog.showModal()
    closeButton.focus()
  }

  dispose(): void {
    this.cleanup?.()
  }
}
