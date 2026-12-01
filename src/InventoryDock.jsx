import { useEffect, useMemo, useRef, useState } from 'react'
import { imageFiles } from './lib/useInventory.js'

const SIZE_KEY = "solrng-inv-size"
const SIZES = [
  ["s", "Nhỏ"],
  ["m", "Vừa"],
  ["l", "Lớn"],
]

/**
 * Floating panel showing the player's inventory screenshots while browsing recipes.
 * Add images by Ctrl+V anywhere on the page, drag & drop, or the file picker.
 */
export default function InventoryDock({ inv, open, setOpen }) {
  const { imgs, add, remove } = inv
  const [cur, setCur] = useState(null)
  const [zoom, setZoom] = useState(false)
  const [over, setOver] = useState(false)
  const [size, setSizeState] = useState(() => {
    try {
      return localStorage.getItem(SIZE_KEY) || "m"
    } catch {
      return "m"
    }
  })
  const setSize = (v) => {
    setSizeState(v)
    try {
      localStorage.setItem(SIZE_KEY, v)
    } catch {
      /* ignore */
    }
  }
  const fileRef = useRef(null)

  const urls = useMemo(() => new Map(imgs.map((x) => [x.id, URL.createObjectURL(x.blob)])), [imgs])
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls])

  const shown = imgs.find((x) => x.id === cur) ?? imgs.at(-1)

  const addAndShow = (files) => {
    const added = add(files)
    if (added.length) {
      setCur(added.at(-1).id)
      setOpen(true)
    }
    return added.length
  }

  // Ctrl+V anywhere: only grab the paste if the clipboard actually holds an image
  useEffect(() => {
    const onPaste = (e) => {
      const files = imageFiles(e.clipboardData?.files)
      if (files.length && addAndShow(files)) e.preventDefault()
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  })

  useEffect(() => {
    if (!zoom) return
    const onKey = (e) => e.key === 'Escape' && setZoom(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoom])

  if (!open) return null

  return (
    <>
      <aside
        className={`inv-dock card size-${size}` + (over ? ' over' : '')}
        aria-label="Ảnh balo"
        onDragOver={(e) => {
          e.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault()
          setOver(false)
          addAndShow(e.dataTransfer.files)
        }}
      >
        <div className="inv-head">
          <b>🎒 Balo của tôi</b>
          <div className="controls">
            {SIZES.map(([k, label]) => (
              <button key={k} className={"chip" + (size === k ? " primary" : "")} onClick={() => setSize(k)} title={"Khung " + label.toLowerCase()}>
                {label}
              </button>
            ))}
            <button className="chip" onClick={() => fileRef.current?.click()} title={shown ? "Chọn ảnh khác từ máy (thay ảnh hiện tại)" : "Chọn ảnh từ máy"}>
              {shown ? "Đổi ảnh" : "+ Chọn ảnh"}
            </button>
            <button className="chip" onClick={() => setOpen(false)} title="Ẩn (ảnh vẫn được giữ)">
              ✕
            </button>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              addAndShow(e.target.files)
              e.target.value = ''
            }}
          />
        </div>

        {shown ? (
          <div className="inv-view">
            <img src={urls.get(shown.id)} alt="Ảnh balo" onClick={() => setZoom(true)} title="Bấm để phóng to" />
            <div className="inv-actions">
              <span className="muted small">Bấm ảnh để phóng to · Ctrl+V ảnh mới để thay</span>
              <button className="chip danger" onClick={() => remove(shown.id)}>
                Xoá ảnh
              </button>
            </div>
          </div>
        ) : (
          <button className="inv-empty" onClick={() => fileRef.current?.click()}>
            <b>Chưa có ảnh</b>
            <span>
              Chụp màn hình balo trong game (Win + Shift + S) rồi nhấn <kbd>Ctrl</kbd> + <kbd>V</kbd> ở bất kỳ đâu trên
              trang, hoặc kéo thả / bấm để chọn ảnh.
            </span>
          </button>
        )}
      </aside>

      {zoom && shown && (
        <div className="inv-zoom" onClick={() => setZoom(false)} role="dialog" aria-label="Ảnh balo phóng to">
          <img src={urls.get(shown.id)} alt="Ảnh balo phóng to" />
        </div>
      )}
    </>
  )
}
