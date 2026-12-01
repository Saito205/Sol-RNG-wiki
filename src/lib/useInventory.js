import { useEffect, useState } from 'react'
import { deleteImage, loadImages, saveImage } from './imageStore.js'

export const imageFiles = (list) => [...(list ?? [])].filter((f) => f.type.startsWith('image/'))

/**
 * Hook: the ONE inventory screenshot, persisted in IndexedDB.
 * `imgs` is [] or [image]; adding a new image replaces (and deletes) the old one.
 */
export function useInventory() {
  const [imgs, setImgs] = useState([])
  useEffect(() => {
    let alive = true
    loadImages().then((list) => {
      // older versions kept several images: keep only the newest, drop the rest
      list.slice(0, -1).forEach((x) => deleteImage(x.id))
      if (alive) setImgs((cur) => (cur.length ? cur : list.slice(-1)))
    })
    return () => {
      alive = false
    }
  }, [])
  const add = (files) => {
    const blob = imageFiles(files).at(-1)
    if (!blob) return []
    const img = {
      id: Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      blob,
      name: blob.name || 'Ảnh dán',
      addedAt: Date.now(),
    }
    setImgs((cur) => {
      cur.forEach((x) => deleteImage(x.id))
      return [img]
    })
    saveImage(img)
    return [img]
  }
  const remove = (id) => {
    deleteImage(id)
    setImgs((cur) => cur.filter((x) => x.id !== id))
  }
  return { imgs, add, remove }
}
