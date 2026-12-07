import { motion } from 'framer-motion'
import { X } from 'lucide-react'
import type { ReactNode } from 'react'

export function Shell({ title, accent, children, onClose, wide }: { title: string; accent: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <motion.div
      className="absolute inset-0 z-30 flex items-center justify-center bg-black/45 p-3 sm:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <motion.div
        className={`pixel-panel max-h-full w-full overflow-y-auto ${wide ? 'max-w-4xl' : 'max-w-xl'}`}
        initial={{ y: 24, scale: 0.97, opacity: 0 }}
        animate={{ y: 0, scale: 1, opacity: 1 }}
        exit={{ y: 24, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
      >
        <div className="flex items-center justify-between gap-3 border-b-4 border-black/70 px-4 py-3 text-white" style={{ background: accent }}>
          <h2 className="font-pixel text-xs leading-relaxed sm:text-sm">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded p-1 hover:bg-black/20 focus-visible:outline-2 focus-visible:outline-yellow-300">
            <X size={20} />
          </button>
        </div>
        <div className="p-4 sm:p-5">{children}</div>
      </motion.div>
    </motion.div>
  )
}

export function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((p) => (
        <span key={p} className="border-2 border-black/60 bg-white/70 px-2 py-0.5 text-xs font-semibold">
          {p}
        </span>
      ))}
    </div>
  )
}

export function Heading({ children }: { children: ReactNode }) {
  return <h3 className="font-pixel mb-1.5 mt-4 text-[10px] uppercase text-slate-700 first:mt-0">{children}</h3>
}
