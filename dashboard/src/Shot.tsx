import { useRef, useState } from 'react'

// A step screenshot at a fixed 16:10 frame. With `enlarge`, clicking opens it full size in a dialog.
export function Shot({ src, alt, enlarge = false }: { src: string | null; alt: string; enlarge?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [broken, setBroken] = useState(false)

  if (!src || broken) {
    return (
      <span className="flex aspect-[16/10] w-full items-center justify-center bg-paper-2 p-3 text-center text-sm text-muted">
        {broken ? 'Screenshot failed to load' : 'No screenshot for this step'}
      </span>
    )
  }

  const img = (
    <img
      src={src}
      alt={alt}
      loading={enlarge ? 'eager' : 'lazy'}
      fetchPriority={enlarge ? 'high' : 'auto'}
      onError={() => setBroken(true)}
      className="aspect-[16/10] w-full bg-paper-2 object-contain"
    />
  )
  if (!enlarge) return img

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="block w-full cursor-zoom-in"
        aria-label={`Enlarge screenshot: ${alt}`}
      >
        {img}
      </button>
      <dialog
        ref={dialog}
        className="lightbox relative m-auto"
        aria-label={alt}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="absolute top-2 right-2 z-10 flex h-10 w-10 items-center justify-center bg-ink/70 text-paper font-bold text-lg leading-none"
          aria-label="Close"
        >
          &times;
        </button>
        <img src={src} alt={alt} className="max-h-[80dvh] w-auto" />
        <div className="flex items-center justify-between gap-4 border-t-2 border-ink px-4 py-2">
          <p className="text-sm">{alt}</p>
          <button type="button" className="btn btn-line" onClick={() => dialog.current?.close()}>
            Close
          </button>
        </div>
      </dialog>
    </>
  )
}
