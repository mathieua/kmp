import { useState, useCallback } from 'react'
import type { UploadedItem, Category } from '../types/portal.types'
import { portalApi } from '../api/portalApi'

interface UploadMeta {
  title: string
  artist: string
  category: Category
  /** Ids of other clocks to copy it to */
  copyTo: string[]
}

export function useUpload() {
  const [progress, setProgress] = useState(0)
  const [isUploading, setIsUploading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const upload = useCallback(async (file: File, meta: UploadMeta): Promise<UploadedItem> => {
    setIsUploading(true)
    setProgress(0)
    setError(null)

    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', meta.title)
    formData.append('artist', meta.artist)
    formData.append('category', meta.category)
    formData.append('copyTo', JSON.stringify(meta.copyTo))

    try {
      const item = await portalApi.uploadXhr(formData, setProgress)
      return item
    } catch (err: unknown) {
      const msg = (err as Error).message
      setError(msg)
      throw err
    } finally {
      setIsUploading(false)
    }
  }, [])

  return { upload, progress, isUploading, error }
}
