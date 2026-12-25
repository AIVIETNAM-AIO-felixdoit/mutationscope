import { useEffect, useRef, useState } from 'react'
import { fetchStructure, plddtBand, plddtByResidue } from '../lib/api'
import type { GeneModel } from '../lib/genetics'

type Viewer = {
  addModel: (data: string, format: string) => void
  setStyle: (sel: unknown, style: unknown) => void
  addStyle: (sel: unknown, style: unknown) => void
  addSurface?: (type: unknown, style: unknown, sel: unknown) => void
  zoomTo: (sel?: unknown) => void
  zoom: (factor: number, duration?: number) => void
  render: () => void
  clear: () => void
  resize: () => void
  spin: (axis: string | boolean, speed?: number) => void
  setBackgroundColor: (color: string, alpha?: number) => void
  removeAllModels: () => void
  center: (sel?: unknown, duration?: number) => void
}

interface Props {
  gene: GeneModel
  /** Residues the variant touches, 1-based. */
  highlight: number[]
  /** The single residue the camera should settle on. */
  focusResidue: number | null
  /** True when the change ends the protein early. */
  truncatesFrom: number | null
  onPlddt: (value: number | null) => void
}

/** Colour ramp AlphaFold uses for model confidence. */
const PLDDT_COLOURS = [
  { min: 90, colour: '#0053d6', label: 'Very high' },
  { min: 70, colour: '#65cbf3', label: 'Confident' },
  { min: 50, colour: '#ffdb13', label: 'Low' },
  { min: 0, colour: '#ff7d45', label: 'Very low' },
]

export function StructureView({
  gene,
  highlight,
  focusResidue,
  truncatesFrom,
  onPlddt,
}: Props) {
  const host = useRef<HTMLDivElement>(null)
  const viewer = useRef<Viewer | null>(null)
  const plddt = useRef<Map<number, number>>(new Map())
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  const [message, setMessage] = useState('')
  const [spinning, setSpinning] = useState(false)

  // Load the model whenever the gene changes.
  useEffect(() => {
    let cancelled = false
    setStatus('loading')
    setMessage('')

    ;(async () => {
      try {
        const [{ default: $3Dmol }, pdb] = await Promise.all([
          import('3dmol'),
          fetchStructure(gene.alphafold.model, gene.alphafold.version),
        ])
        if (cancelled || !host.current) return

        plddt.current = plddtByResidue(pdb)

        if (!viewer.current) {
          viewer.current = ($3Dmol as any).createViewer(host.current, {
            // 3Dmol copies this straight onto the <canvas> it creates; without it
            // the canvas is rendered with id="undefined".
            id: 'structure-viewer-canvas',
            backgroundColor: '#15302a',
            antialias: true,
          }) as Viewer
        }
        const v = viewer.current
        v.removeAllModels()
        v.addModel(pdb, 'pdb')
        v.setStyle({}, { cartoon: { colorfunc: colourByConfidence } })
        v.zoomTo()
        v.zoom(1.1)
        v.render()
        if (!cancelled) setStatus('ready')
      } catch (err) {
        if (cancelled) return
        setStatus('error')
        setMessage(err instanceof Error ? err.message : 'Could not load the structure.')
      }
    })()

    return () => {
      cancelled = true
    }
  }, [gene.alphafold.model, gene.alphafold.version])

  // Re-colour when the variant moves.
  useEffect(() => {
    const v = viewer.current
    if (!v || status !== 'ready') return

    v.setStyle({}, { cartoon: { colorfunc: colourByConfidence, opacity: 0.55 } })

    if (truncatesFrom !== null) {
      // The part after the new stop is never built. It stays on screen as a
      // ghost so the amount that is lost can actually be seen, rather than
      // vanishing and leaving a fragment floating in space.
      v.addStyle(
        { resi: `${truncatesFrom}-${gene.proteinLength}` },
        { cartoon: { color: '#8aa39b', opacity: 0.4 } },
      )
      v.addStyle(
        { resi: `1-${Math.max(1, truncatesFrom - 1)}` },
        { cartoon: { colorfunc: colourByConfidence, opacity: 1 } },
      )
    }

    if (highlight.length) {
      const span = highlight.length > 1 ? `${highlight[0]}-${highlight.at(-1)}` : `${highlight[0]}`
      v.addStyle({ resi: span }, { stick: { color: '#d23b2e', radius: 0.28 } })
      v.addStyle({ resi: span }, { cartoon: { color: '#d23b2e', opacity: 1 } })
    }

    const score = focusResidue !== null ? plddt.current.get(focusResidue) : undefined
    onPlddt(typeof score === 'number' ? score : null)

    // Framing. When the change truncates the protein, the whole molecule has to
    // stay in frame or the loss is not visible. For a change at one residue in
    // a large protein, a window around it shows the local fold instead of a
    // distant speck.
    if (truncatesFrom !== null || focusResidue === null) {
      v.zoomTo()
      v.zoom(0.95)
    } else if (gene.proteinLength > 250) {
      const lo = Math.max(1, focusResidue - 16)
      const hi = Math.min(gene.proteinLength, focusResidue + 16)
      v.zoomTo({ resi: `${lo}-${hi}` })
      v.zoom(0.75)
    } else {
      v.zoomTo()
      v.zoom(0.95)
    }
    v.render()
  }, [highlight, focusResidue, truncatesFrom, status, gene.proteinLength, onPlddt])

  // Keep the canvas correct when the window changes shape.
  useEffect(() => {
    const onResize = () => viewer.current?.resize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const toggleSpin = () => {
    const v = viewer.current
    if (!v) return
    v.spin(spinning ? false : 'y', 0.5)
    setSpinning(!spinning)
  }

  const band = (() => {
    if (focusResidue === null) return null
    const score = plddt.current.get(focusResidue)
    return typeof score === 'number' ? { score, ...plddtBand(score) } : null
  })()

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-deep">
      <div
        ref={host}
        id="structure-canvas-host"
        role="img"
        aria-label={`Predicted structure of ${gene.proteinName}, coloured by model confidence`}
        className="relative min-h-0 flex-1"
      />

      {status === 'loading' && (
        <div className="absolute inset-0 grid place-items-center bg-deep text-sm text-white/60">
          <div className="flex flex-col items-center gap-3">
            <div className="h-6 w-6 animate-spin rounded-full border border-white/20 border-t-white/70" />
            Loading the predicted structure
          </div>
        </div>
      )}

      {status === 'error' && (
        <div className="absolute inset-0 grid place-items-center bg-deep p-8 text-center">
          <div className="max-w-sm text-sm text-white/70">
            <p className="font-medium text-white">The structure did not load.</p>
            <p className="mt-2">{message}</p>
            <p className="mt-3 text-white/45">
              Everything else on this page is worked out locally and still applies.
            </p>
          </div>
        </div>
      )}

      {/* Overlay: what you are looking at, and how much to trust it. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4">
        <div className="pointer-events-auto rounded-sm bg-deep/85 px-3 py-2 backdrop-blur">
          <p className="font-mono text-[11px] text-white/55">{gene.alphafold.model}</p>
          <p className="mt-0.5 text-[13px] text-white/90">{gene.proteinName}</p>
        </div>
        <button
          type="button"
          onClick={toggleSpin}
          className="pointer-events-auto rounded-sm bg-deep/85 px-3 py-2 text-[12px] text-white/70 backdrop-blur transition hover:text-white"
        >
          {spinning ? 'Stop turning' : 'Turn'}
        </button>
      </div>

      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex flex-col items-start gap-2 p-4">
        {band && (
          <div className="pointer-events-auto max-w-full rounded-sm bg-deep/85 px-3 py-2 backdrop-blur">
            <p className="text-[11px] text-white/45">
              Model confidence at residue {focusResidue}
            </p>
            <p className="mt-0.5 font-mono text-[15px] text-white tabular">
              {band.score.toFixed(1)}{' '}
              <span className="font-sans text-[12px] text-white/60">{band.label}</span>
            </p>
            <p className="mt-1 max-w-[21rem] text-[11px] leading-snug text-white/50">
              {band.note}
            </p>
          </div>
        )}

        <div className="pointer-events-auto max-w-full rounded-sm bg-deep/85 px-3 py-2 backdrop-blur">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {PLDDT_COLOURS.map((c) => (
              <span key={c.label} className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-[1px]"
                  style={{ background: c.colour }}
                />
                <span className="text-[11px] text-white/65">{c.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>

    </div>
  )
}

/** Colour one atom by the pLDDT stored in its B-factor column. */
function colourByConfidence(atom: { b?: number }): string {
  const b = atom.b ?? 0
  for (const step of PLDDT_COLOURS) if (b >= step.min) return step.colour
  return '#ff7d45'
}
