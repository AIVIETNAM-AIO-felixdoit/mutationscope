import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  HgvsError,
  analyse,
  checkReference,
  describeTranscript,
  parseHgvs,
  type Consequence,
  type GeneModel,
} from './lib/genetics'
import { fetchClinVar, fetchGnomad, fetchVep, type VepResult } from './lib/api'
import { SequenceLane } from './components/SequenceLane'
import { StructureView } from './components/StructureView'
import { ConsequencePanel } from './components/ConsequencePanel'
import { EvidencePanel, type EvidenceState } from './components/EvidencePanel'
import { notableFor } from './data/notable'
import { REFERENCES } from './data/references'
import index from './data/genes/index.json'

const EMPTY_EVIDENCE: EvidenceState = {
  vep: { status: 'idle', data: null },
  clinvar: { status: 'idle', data: null },
  gnomad: { status: 'idle', data: null },
}

export default function App() {
  const [symbol, setSymbol] = useState<string>(index[0].symbol)
  const [gene, setGene] = useState<GeneModel | null>(null)
  const [draft, setDraft] = useState('')
  const [applied, setApplied] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [evidence, setEvidence] = useState<EvidenceState>(EMPTY_EVIDENCE)
  const [plddt, setPlddt] = useState<number | null>(null)
  const [showSources, setShowSources] = useState(false)
  const requestId = useRef(0)

  // Gene models are small, so they load on demand rather than all at once.
  useEffect(() => {
    let cancelled = false
    setGene(null)
    setApplied(null)
    setDraft('')
    setError(null)
    setEvidence(EMPTY_EVIDENCE)
    import(`./data/genes/${symbol}.json`).then((m) => {
      if (!cancelled) setGene(m.default as GeneModel)
    })
    return () => {
      cancelled = true
    }
  }, [symbol])

  const parsed = useMemo(() => {
    if (!gene || !applied) return null
    try {
      const variant = parseHgvs(applied, gene.cds.length)
      const check = checkReference(gene.cds, variant)
      if (!check.ok) {
        return {
          error: `At c.${variant.start} the reference base is ${check.found}, but the notation says ${check.expected}. Check the position against this transcript.`,
          consequence: null,
          variant: null,
        }
      }
      return { error: null, consequence: analyse(gene, variant), variant }
    } catch (err) {
      return {
        error: err instanceof HgvsError ? err.message : 'Could not read that variant.',
        consequence: null,
        variant: null,
      }
    }
  }, [gene, applied])

  const consequence: Consequence | null = parsed?.consequence ?? null

  // Pull the outside evidence once a variant resolves.
  useEffect(() => {
    if (!gene || !consequence || !parsed?.variant) {
      setEvidence(EMPTY_EVIDENCE)
      return
    }
    const id = ++requestId.current
    const hgvs = parsed.variant.hgvs
    const alive = () => id === requestId.current

    setEvidence({
      vep: { status: 'loading', data: null },
      clinvar: { status: 'loading', data: null },
      gnomad: { status: 'loading', data: null },
    })
    ;(async () => {
      let vep: VepResult | null = null
      try {
        vep = await fetchVep(gene.transcriptId, hgvs)
        if (!alive()) return
        setEvidence((s) => ({ ...s, vep: { status: 'done', data: vep } }))
      } catch (err) {
        if (!alive()) return
        setEvidence((s) => ({
          ...s,
          vep: { status: 'error', data: null, error: short(err) },
          gnomad: { status: 'done', data: null },
        }))
      }

      const rsid = vep?.colocatedIds.find((v) => v.startsWith('rs')) ?? null
      const [refAA, altAA] = String(vep?.picked?.aminoAcids ?? '').split('/')

      fetchClinVar({
        hgvsC: hgvs,
        geneSymbol: gene.symbol,
        rsid,
        refAllele: vep?.refAllele,
        altAllele: vep?.altAllele,
        refAminoAcid: refAA || undefined,
        altAminoAcid: altAA || undefined,
      })
        .then((data) => alive() && setEvidence((s) => ({ ...s, clinvar: { status: 'done', data } })))
        .catch(
          (err) =>
            alive() &&
            setEvidence((s) => ({
              ...s,
              clinvar: { status: 'error', data: null, error: short(err) },
            })),
        )

      if (vep?.variantId) {
        fetchGnomad(vep.variantId)
          .then(
            (data) => alive() && setEvidence((s) => ({ ...s, gnomad: { status: 'done', data } })),
          )
          .catch(
            (err) =>
              alive() &&
              setEvidence((s) => ({
                ...s,
                gnomad: { status: 'error', data: null, error: short(err) },
              })),
          )
      } else if (vep) {
        // Indels have no simple chrom-pos-ref-alt key in this form.
        setEvidence((s) => ({ ...s, gnomad: { status: 'done', data: null } }))
      }
    })()
  }, [gene, consequence, parsed])

  const apply = useCallback((text: string) => {
    setError(null)
    setApplied(text.trim())
    setDraft(text.trim())
  }, [])

  const substitute = useCallback(
    (position: number, base: string) => {
      if (!gene) return
      apply(`c.${position}${gene.cds[position - 1].toUpperCase()}>${base}`)
    },
    [gene, apply],
  )

  const reset = () => {
    setApplied(null)
    setDraft('')
    setError(null)
    setEvidence(EMPTY_EVIDENCE)
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header symbol={symbol} onPick={setSymbol} onSources={() => setShowSources(true)} />

      {!gene ? (
        <div className="grid flex-1 place-items-center text-[13px] text-ink-faint">
          Loading {symbol}
        </div>
      ) : (
        <main className="flex-1">
          {/* Gene identity */}
          <section className="border-b border-rule px-6 py-5 md:px-10">
            <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <h1 className="font-serif text-[27px] leading-none">{gene.symbol}</h1>
              <p className="text-[15px] text-ink-soft">{gene.proteinName}</p>
            </div>
            <p className="mt-2.5 max-w-[72ch] text-[14px] leading-relaxed text-ink-soft">
              {gene.blurb}
            </p>
            <p className="mt-3 font-mono text-[11px] text-ink-faint">
              {describeTranscript(gene)} · {gene.cds.length} nt coding · {gene.proteinLength} aa ·{' '}
              {gene.codingExonCount} coding exons
            </p>
          </section>

          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
            {/* Left: input, sequence, consequence */}
            <div className="min-w-0 border-rule lg:border-r">
              <section className="border-b border-rule px-6 py-5 md:px-10">
                <VariantInput
                  draft={draft}
                  setDraft={setDraft}
                  onApply={apply}
                  onReset={reset}
                  error={parsed?.error ?? error}
                  active={applied}
                />
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {notableFor(symbol).map((v) => (
                    <button
                      key={v.hgvs}
                      type="button"
                      onClick={() => apply(v.hgvs)}
                      title={v.note}
                      className={`rounded-sm border px-2.5 py-1.5 text-left text-[12px] transition ${
                        applied === v.hgvs
                          ? 'border-ink bg-ink text-bench'
                          : 'border-rule text-ink-soft hover:border-ink hover:text-ink'
                      }`}
                    >
                      <span className="font-mono">{v.hgvs}</span>
                      {v.alias && (
                        <span
                          className={
                            applied === v.hgvs ? ' text-bench/70' : ' text-ink-faint'
                          }
                        >
                          {' '}
                          {v.alias}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              </section>

              <section className="border-b border-rule px-6 py-6 md:px-10">
                <SequenceLane
                  gene={gene}
                  consequence={consequence}
                  anchor={parsed?.variant?.start ?? null}
                  onSubstitute={substitute}
                />
              </section>

              <section className="px-6 py-6 md:px-10">
                {consequence ? (
                  <ConsequencePanel gene={gene} consequence={consequence} />
                ) : (
                  <EmptyState gene={gene} />
                )}
              </section>
            </div>

            {/* Right: structure and evidence */}
            <div className="flex min-w-0 flex-col border-t border-rule lg:border-t-0">
              <div className="h-[22rem] lg:sticky lg:top-0 lg:h-[62vh]">
                <StructureView
                  gene={gene}
                  highlight={consequence?.affectedResidues.slice(0, 1) ?? []}
                  focusResidue={consequence?.residue ?? null}
                  truncatesFrom={
                    consequence &&
                    (consequence.frameshift || consequence.term === 'stop_gained')
                      ? consequence.residue
                      : null
                  }
                  onPlddt={setPlddt}
                />
              </div>

              {consequence && parsed?.variant ? (
                <EvidencePanel
                  evidence={evidence}
                  consequence={consequence}
                  hgvsC={parsed.variant.hgvs}
                  geneSymbol={gene.symbol}
                />
              ) : (
                <div className="px-5 py-6 text-[13px] leading-relaxed text-ink-soft">
                  Pick a variant and this column fills with what the public databases know about
                  it: whether a laboratory has ever classified it, how often it turns up across
                  human populations, and whether an independent predictor reaches the same
                  conclusion as the analysis on the left.
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      <Footer onSources={() => setShowSources(true)} />
      {showSources && <Sources onClose={() => setShowSources(false)} />}
      <span className="sr-only" aria-live="polite">
        {consequence ? `${consequence.hgvsProtein}. ${consequence.summary}` : ''}
        {plddt !== null ? ` Model confidence ${plddt.toFixed(0)}.` : ''}
      </span>
    </div>
  )
}

const short = (err: unknown) => (err instanceof Error ? err.message : 'failed')

function Header({
  symbol,
  onPick,
  onSources,
}: {
  symbol: string
  onPick: (s: string) => void
  onSources: () => void
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-rule bg-bench/95 backdrop-blur">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-6 py-3 md:px-10">
        <div className="flex items-baseline gap-2.5">
          <span className="font-serif text-[18px] tracking-tight">MutationScope</span>
          <span className="hidden text-[12px] text-ink-faint sm:inline">
            one base at a time, all the way to the fold
          </span>
        </div>

        <nav className="flex flex-1 flex-wrap items-center gap-1">
          {index.map((g) => (
            <button
              key={g.symbol}
              type="button"
              onClick={() => onPick(g.symbol)}
              className={`rounded-sm px-2.5 py-1 font-mono text-[13px] transition ${
                g.symbol === symbol
                  ? 'bg-ink text-bench'
                  : 'text-ink-soft hover:bg-rule-soft hover:text-ink'
              }`}
            >
              {g.symbol}
            </button>
          ))}
        </nav>

        <button
          type="button"
          onClick={onSources}
          className="text-[12px] text-ink-soft underline decoration-rule underline-offset-2 transition hover:text-ink"
        >
          Sources
        </button>
      </div>
    </header>
  )
}

function VariantInput({
  draft,
  setDraft,
  onApply,
  onReset,
  error,
  active,
}: {
  draft: string
  setDraft: (s: string) => void
  onApply: (s: string) => void
  onReset: () => void
  error: string | null
  active: string | null
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        onApply(draft)
      }}
    >
      <label htmlFor="variant" className="block text-[13px] text-ink-soft">
        Write a change in coding notation, or click a base in the sequence below
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        <input
          id="variant"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="c.20A>T"
          spellCheck={false}
          autoComplete="off"
          className="min-w-[13rem] flex-1 rounded-sm border border-rule bg-paper px-3 py-2 font-mono text-[14px] outline-none transition placeholder:text-ink-faint focus:border-ink"
        />
        <button
          type="submit"
          className="rounded-sm bg-ink px-4 py-2 text-[13px] text-bench transition hover:bg-deep-2"
        >
          Apply change
        </button>
        {active && (
          <button
            type="button"
            onClick={onReset}
            className="rounded-sm border border-rule px-3 py-2 text-[13px] text-ink-soft transition hover:border-ink hover:text-ink"
          >
            Back to reference
          </button>
        )}
      </div>
      {error && (
        <p className="mt-2 max-w-[62ch] text-[13px] leading-relaxed text-signal">{error}</p>
      )}
    </form>
  )
}

function EmptyState({ gene }: { gene: GeneModel }) {
  return (
    <div className="max-w-[66ch]">
      <h2 className="font-serif text-[20px]">The reference, before anything changes</h2>
      <p className="mt-2.5 text-[14px] leading-relaxed text-ink-soft">
        You are looking at the real coding sequence of {gene.symbol} and the predicted fold of the
        protein it makes. Change one base and this page will work out what the ribosome reads
        instead, how long the protein gets, whether the cell destroys the transcript before it is
        ever built, and where on the structure the damage lands.
      </p>
      <p className="mt-3 text-[14px] leading-relaxed text-ink-soft">
        Nothing here is pre-computed. The translation runs in your browser against the reference
        sequence, and the evidence beside it is fetched from ClinVar, gnomAD and Ensembl when you
        ask.
      </p>
    </div>
  )
}

function Footer({ onSources }: { onSources: () => void }) {
  return (
    <footer className="border-t border-rule px-6 py-5 md:px-10">
      <p className="max-w-[76ch] text-[12px] leading-relaxed text-ink-faint">
        MutationScope is a teaching tool built for exploring how a change in DNA becomes a change
        in protein. It is not a clinical instrument, it does not classify variants, and nothing
        here should be used to make a decision about anyone's health. Clinical classifications
        shown are ClinVar's, reported as ClinVar reports them.{' '}
        <button
          type="button"
          onClick={onSources}
          className="underline decoration-rule underline-offset-2 transition hover:text-ink"
        >
          Sources and methods
        </button>
      </p>
    </footer>
  )
}

function Sources({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
    }
  }, [onClose])

  const groups = [
    { kind: 'method' as const, title: 'Rules this tool applies' },
    { kind: 'database' as const, title: 'Data it reads' },
    { kind: 'tool' as const, title: 'Tools it calls' },
    { kind: 'history' as const, title: 'Background' },
  ]

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-ink/35 px-4 py-10 backdrop-blur-sm"
      onClick={onClose}
      role="presentation"
    >
      <div
        className="mx-auto max-w-[46rem] rounded-sm bg-bench p-7 md:p-10"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Sources and methods"
      >
        <div className="flex items-start justify-between gap-6">
          <h2 className="font-serif text-[24px] leading-tight">Sources and methods</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-rule px-2.5 py-1 text-[12px] text-ink-soft transition hover:border-ink hover:text-ink"
          >
            Close
          </button>
        </div>

        <p className="mt-3 max-w-[64ch] text-[13px] leading-relaxed text-ink-soft">
          The reading frame, the genetic code and the decay rule are implemented in this page and
          run in your browser. Everything clinical comes from a database and is attributed to it.
        </p>

        {groups.map((g) => {
          const items = REFERENCES.filter((r) => r.kind === g.kind)
          if (!items.length) return null
          return (
            <section key={g.kind} className="mt-7">
              <h3 className="text-[13px] text-ink-faint">{g.title}</h3>
              <ul className="mt-2.5 flex flex-col gap-4">
                {items.map((r) => (
                  <li key={r.id}>
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="font-serif text-[15px] leading-snug underline decoration-rule underline-offset-2 transition hover:decoration-ink"
                    >
                      {r.title}
                    </a>
                    <p className="mt-0.5 text-[12px] leading-snug text-ink-soft">
                      {r.authors} · {r.where}
                    </p>
                    <p className="mt-1 text-[12px] leading-snug text-ink-faint">{r.usedFor}</p>
                  </li>
                ))}
              </ul>
            </section>
          )
        })}
      </div>
    </div>
  )
}
