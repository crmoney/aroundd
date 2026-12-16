export const UPLOAD_MAX_LONGEST_EDGE = 1600
export const AVATAR_MAX_LONGEST_EDGE = 512
const JPEG_QUALITY = 0.8

export type ResizeImageOptions = {
  maxEdge?: number
  /** When false, any raster image type the browser can decode is accepted (e.g. GIF avatars). */
  strictTypes?: boolean
}

type DrawableImage = HTMLImageElement | ImageBitmap

function fitWithinMaxEdge(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  if (width <= maxEdge && height <= maxEdge) {
    return { width, height }
  }

  if (width >= height) {
    return {
      width: maxEdge,
      height: Math.round(height * (maxEdge / width)),
    }
  }

  return {
    width: Math.round(width * (maxEdge / height)),
    height: maxEdge,
  }
}

async function loadDrawableImage(file: File): Promise<DrawableImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file)
    } catch {
      // Fall back to Image element (Safari often decodes HEIC here).
    }
  }

  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const image = new Image()

    image.onload = () => {
      URL.revokeObjectURL(url)
      resolve(image)
    }

    image.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read image file'))
    }

    image.src = url
  })
}

function releaseDrawableImage(image: DrawableImage) {
  if ('close' in image && typeof image.close === 'function') {
    image.close()
  }
}

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export async function resizeImageForUpload(
  file: File,
  options: ResizeImageOptions = {},
): Promise<File> {
  const maxEdge = options.maxEdge ?? UPLOAD_MAX_LONGEST_EDGE
  const strictTypes = options.strictTypes ?? maxEdge >= UPLOAD_MAX_LONGEST_EDGE

  if (strictTypes) {
    if (!file.type.startsWith('image/') || !ACCEPTED_IMAGE_TYPES.has(file.type)) {
      throw new Error('Please choose a JPEG, PNG, or WebP image.')
    }
  } else if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error('Please choose a JPEG, PNG, WebP, or GIF image.')
  }

  const source = await loadDrawableImage(file)
  const { width, height } = fitWithinMaxEdge(source.width, source.height, maxEdge)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')
  if (!context) {
    releaseDrawableImage(source)
    throw new Error('Could not prepare image for upload')
  }

  context.drawImage(source, 0, 0, width, height)
  releaseDrawableImage(source)

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result)
          return
        }
        reject(new Error('Failed to encode image'))
      },
      'image/jpeg',
      JPEG_QUALITY,
    )
  })

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo'

  return new File([blob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  })
}
