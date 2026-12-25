import { useEffect, useMemo, useRef, useState } from 'react'
import { CODON_TABLE, aa, exonAt, type Consequence, type GeneModel } from '../lib/genetics'

const BASE_COLOUR: Record<string, string> = {
  A: 'text-base-a',
  C: 'text-base-c',
  G: 'text-base-g',
  T: 'text-base-t',
}

const OTHER_BASES: Record<string, string[]> = {
  A: ['C', 'G', 'T'],
  C: ['A', 'G', 'T'],
  G: ['A', 'C', 'T'],
  T: ['A', 'C', 'G'],
}

interface Props {
  gene: GeneModel
  consequence: Consequence | null
  /** 1-based CDS position the variant starts at, for centring the window. */
  anchor: number | null
  onSubstitute: (cdsPosition: number, base: string) => void
}

const WINDOW_CODONS = 22

export function SequenceLane({ gene, consequence, anchor, onSubstitute }: Props) {
  const totalCodons = Math.floor(gene.cds.length / 3)
  const anchorCodon = anchor ? Math.ceil(anchor / 3) : 1
  const [start, setStart] = useState(() => clampStart(anchorCodon, totalCodons))
  const [open, setOpen] = useState<number | null>(null)
  const laneRef = useRef<HTMLDivElement>(null)

  // Follow the variant when it moves somewhere off screen.
  useEffect(() => {
    if (!anchor) return
    const codon = Math.ceil(anchor / 3)
    setStart((current) =>
      codon < current + 2 || codon > current + WINDOW_CODONS - 3
        ? clampStart(codon, totalCodons)
        : current,
    )
  }, [anchor, totalCodons])

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (laneRef.current && !laneRef.current.contains(e.target as Node)) setOpen(null)
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  const mutantCds = consequence?.mutantCds ?? null
  const frameshiftFrom = consequence?.frameshift ? consequence.residue : null

  const codons = useMemo(() => {
    const out = []
    for (let c = start; c < start + WINDOW_CODONS && c <= totalCodons; c++) {
      const i = (c - 1) * 3
      const refCodon = gene.cds.slice(i, i + 3)
      const mutCodon = mutantCds ? mutantCds.slice(i, i + 3) : null
      out.push({
        number: c,
        cdsStart: i + 1,
        ref: refCodon,
        refAa: CODON_TABLE[refCodon.toUpperCase()] ?? '?',
        mut: mutCodon,
        mutAa: mutCodon ? (CODON_TABLE[mutCodon.toUpperCase()] ?? '?') : null,
        exon: exonAt(gene, i + 1),
      })
    }
    return out
  }, [gene, start, totalCodons, mutantCds])

  const shift = (delta: number) => setStart((s) => clampStart(s + delta, totalCodons))

  return (
    <div ref={laneRef} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div className="flex items-baseline gap-3">
          <h2 className="font-serif text-[17px]">Coding sequence</h2>
          <span className="font-mono text-[12px] text-ink-faint tabular">
            codon {start}–{Math.min(start + WINDOW_CODONS - 1, totalCodons)} of{' '}
            {gene.proteinLength} plus the stop
          </span>
        </div>
        <div className="flex items-center gap-1">
          <StepButton onClick={() => shift(-WINDOW_CODONS)} disabled={start <= 1} label="Back">
            ◀
          </StepButton>
          <StepButton
            onClick={() => shift(WINDOW_CODONS)}
            disabled={start + WINDOW_CODONS > totalCodons}
            label="Forward"
          >
            ▶
          </StepButton>
        </div>
      </div>

      <p className="text-[13px] leading-relaxed text-ink-soft">
        Click any base to change it. The row beneath shows what the ribosome reads after the change.
      </p>

      <div className="lane-scroll overflow-x-auto pb-1">
        <div className="inline-flex min-w-full gap-[3px]">
          {codons.map((codon) => {
            const changed =
              codon.mut !== null && codon.mut.toUpperCase() !== codon.ref.toUpperCase()
            const past = frameshiftFrom !== null && codon.number >= frameshiftFrom
            const isStop = codon.mutAa === '*'
            const refIsStop = codon.refAa === '*'

            return (
              <div key={codon.number} className="flex min-w-[2.9rem] flex-col items-stretch">
                {/* exon ribbon */}
                <div
                  className="mb-1 h-[3px] rounded-full"
                  style={{
                    background:
                      codon.exon && codon.exon.exon % 2 === 0 ? '#c3cdc6' : '#dfe5de',
                  }}
                  title={codon.exon ? `Exon ${codon.exon.exon}` : undefined}
                />

                <span className="mb-0.5 text-center font-mono text-[10px] text-ink-faint tabular">
                  {codon.number}
                </span>

                {/* reference bases, clickable */}
                <div className="flex justify-center gap-[1px]">
                  {codon.ref.split('').map((base, k) => {
                    const pos = codon.cdsStart + k
                    return (
                      <BaseCell
                        key={pos}
                        base={base}
                        position={pos}
                        isOpen={open === pos}
                        onOpen={() => setOpen(open === pos ? null : pos)}
                        onPick={(b) => {
                          onSubstitute(pos, b)
                          setOpen(null)
                        }}
                      />
                    )
                  })}
                </div>

                <span
                  className={`mt-1 text-center font-mono text-[12px] ${
                    refIsStop ? 'text-signal' : 'text-ink-soft'
                  }`}
                  title={aa(codon.refAa).name}
                >
                  {aa(codon.refAa).three}
                </span>

                {/* mutant row */}
                {codon.mut !== null && (
                  <>
                    <div
                      className={`mt-2 flex justify-center gap-[1px] rounded-[2px] py-[2px] ${
                        changed ? 'bg-[#fbe3e0]' : past ? 'bg-[#f3eddc]' : ''
                      }`}
                    >
                      {codon.mut.split('').map((base, k) => (
                        <span
                          key={k}
                          className={`w-[0.82rem] text-center font-mono text-[13px] ${
                            BASE_COLOUR[base.toUpperCase()] ?? 'text-ink-faint'
                          }`}
                        >
                          {base}
                        </span>
                      ))}
                    </div>
                    <span
                      className={`mt-1 text-center font-mono text-[12px] ${
                        isStop
                          ? 'font-semibold text-signal'
                          : codon.mutAa !== codon.refAa
                            ? 'font-semibold text-ink'
                            : 'text-ink-faint'
                      }`}
                      title={aa(codon.mutAa ?? '?').name}
                    >
                      {aa(codon.mutAa ?? '?').three}
                    </span>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {consequence?.frameshift && (
        <p className="text-[13px] leading-relaxed text-ink-soft">
          From codon {consequence.residue} the frame is shifted, so the shaded codons are read in
          groups of three that start one or two bases later than before. None of the amino acids
          after that point are the ones the gene normally makes.
        </p>
      )}
    </div>
  )
}

function clampStart(codon: number, total: number) {
  const ideal = codon - Math.floor(WINDOW_CODONS / 2)
  return Math.max(1, Math.min(ideal, Math.max(1, total - WINDOW_CODONS + 1)))
}

function StepButton({
  onClick,
  disabled,
  label,
  children,
}: {
  onClick: () => void
  disabled: boolean
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="h-7 w-7 rounded-sm border border-rule text-[11px] text-ink-soft transition hover:border-ink hover:text-ink disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:border-rule disabled:hover:text-ink-soft"
    >
      {children}
    </button>
  )
}

function BaseCell({
  base,
  position,
  isOpen,
  onOpen,
  onPick,
}: {
  base: string
  position: number
  isOpen: boolean
  onOpen: () => void
  onPick: (base: string) => void
}) {
  const upper = base.toUpperCase()
  return (
    <span className="relative">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Position ${position}, currently ${upper}`}
        className={`w-[0.82rem] rounded-[2px] text-center font-mono text-[13px] transition hover:bg-[#e3e9e2] ${
          BASE_COLOUR[upper] ?? 'text-ink'
        } ${isOpen ? 'bg-[#dde5dc]' : ''}`}
      >
        {upper}
      </button>

      {isOpen && (
        <span className="absolute left-1/2 top-full z-20 mt-1 flex -translate-x-1/2 gap-[2px] rounded-sm border border-rule bg-paper p-1 shadow-[0_6px_18px_-8px_rgba(16,33,28,0.45)]">
          {(OTHER_BASES[upper] ?? []).map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onPick(b)}
              className={`h-6 w-6 rounded-[2px] font-mono text-[13px] transition hover:bg-[#e3e9e2] ${
                BASE_COLOUR[b]
              }`}
              title={`Change position ${position} to ${b}`}
            >
              {b}
            </button>
          ))}
        </span>
      )}
    </span>
  )
}
