import { reviewStars, type ClinVarLookup, type GnomadResult, type VepResult } from '../lib/api'
import type { Consequence } from '../lib/genetics'

export interface EvidenceState {
  vep: { status: 'idle' | 'loading' | 'done' | 'error'; data: VepResult | null; error?: string }
  clinvar: { status: 'idle' | 'loading' | 'done' | 'error'; data: ClinVarLookup | null; error?: string }
  gnomad: { status: 'idle' | 'loading' | 'done' | 'error'; data: GnomadResult | null; error?: string }
}

const CLASS_TONE = (text: string): string => {
  const t = text.toLowerCase()
  if (t.includes('conflicting')) return 'var(--color-unsure)'
  if (t.includes('pathogenic')) return 'var(--color-flag)'
  if (t.includes('benign')) return 'var(--color-calm)'
  return 'var(--color-ink-faint)'
}

interface Props {
  evidence: EvidenceState
  consequence: Consequence
  hgvsC: string
  geneSymbol: string
}

export function EvidencePanel({ evidence, consequence, hgvsC, geneSymbol }: Props) {
  return (
    <div className="flex flex-col divide-y divide-rule-soft">
      <ClinVarBlock lookup={evidence.clinvar} hgvsC={hgvsC} geneSymbol={geneSymbol} />
      <FrequencyBlock state={evidence.gnomad} />
      <PredictorBlock state={evidence.vep} consequence={consequence} />
    </div>
  )
}

/* ------------------------------------------------------------------ */

function Block({
  title,
  source,
  href,
  children,
}: {
  title: string
  source: string
  href: string
  children: React.ReactNode
}) {
  return (
    <section className="px-5 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-serif text-[15px]">{title}</h3>
        <a
          href={href}
          target="_blank"
          rel="noreferrer noopener"
          className="text-[11px] text-ink-faint underline decoration-rule underline-offset-2 transition hover:text-ink"
        >
          {source}
        </a>
      </div>
      <div className="mt-2.5">{children}</div>
    </section>
  )
}

function Waiting({ what }: { what: string }) {
  return (
    <p className="flex items-center gap-2 text-[13px] text-ink-faint">
      <span className="inline-block h-3 w-3 animate-spin rounded-full border border-rule border-t-ink-soft" />
      Asking {what}
    </p>
  )
}

function Failed({ what, error }: { what: string; error?: string }) {
  return (
    <p className="text-[13px] leading-relaxed text-ink-soft">
      {what} could not be reached{error ? ` (${error})` : ''}. The analysis on the left is worked
      out in your browser and does not depend on it.
    </p>
  )
}

/* ------------------------------------------------------------------ */

function ClinVarBlock({
  lookup,
  hgvsC,
  geneSymbol,
}: {
  lookup: EvidenceState['clinvar']
  hgvsC: string
  geneSymbol: string
}) {
  const searchUrl = `https://www.ncbi.nlm.nih.gov/clinvar/?term=${encodeURIComponent(
    `${geneSymbol}[gene] AND "${hgvsC}"`,
  )}`

  return (
    <Block title="Has anyone seen this in a patient?" source="ClinVar" href={searchUrl}>
      {lookup.status === 'loading' && <Waiting what="ClinVar" />}
      {lookup.status === 'error' && <Failed what="ClinVar" error={lookup.error} />}

      {lookup.status === 'done' && lookup.data && (
        <>
          {lookup.data.exact.length === 0 ? (
            <div className="text-[13px] leading-relaxed text-ink-soft">
              <p className="text-ink">No record of this exact variant.</p>
              <p className="mt-1.5">
                Most changes that can be written down have never been reported in a patient, so
                this is the ordinary answer rather than a failure.
                {lookup.data.searched > 0 && (
                  <>
                    {' '}
                    The search returned {lookup.data.searched} nearby record
                    {lookup.data.searched === 1 ? '' : 's'}, all for different variants, and none
                    are shown here.
                  </>
                )}
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3.5">
              {lookup.data.exact.slice(0, 3).map((r) => (
                <li key={r.uid}>
                  <div className="flex items-center gap-2">
                    <span
                      className="inline-block h-2 w-2 rounded-full"
                      style={{ background: CLASS_TONE(r.classification) }}
                    />
                    <span className="text-[14px] text-ink">{r.classification}</span>
                    <Stars count={reviewStars(r.reviewStatus)} />
                  </div>
                  <p className="mt-1 font-mono text-[11px] leading-snug text-ink-faint">
                    {r.title}
                  </p>
                  {r.conditions.length > 0 && (
                    <p className="mt-1 text-[12px] leading-snug text-ink-soft">
                      Reported for {r.conditions.slice(0, 2).join('; ')}
                      {r.conditions.length > 2 && ` and ${r.conditions.length - 2} more`}
                    </p>
                  )}
                  {r.lastEvaluated && (
                    <p className="mt-0.5 text-[11px] text-ink-faint">
                      Last reviewed {r.lastEvaluated.split(' ')[0]}
                    </p>
                  )}
                </li>
              ))}

              {/* The numbering caveat, surfaced only when it actually applies. */}
              {lookup.data.exact[0] &&
                !lookup.data.exact[0].title.includes(hgvsC) && (
                  <li className="rounded-sm bg-[#f3eddc] px-3 py-2.5 text-[12px] leading-relaxed text-ink-soft">
                    ClinVar writes this change as a different coding position because it measures
                    from a longer reference transcript. It is the same change to the same base of
                    the same chromosome, matched here by its dbSNP identifier
                    {lookup.data.rsid ? ` ${lookup.data.rsid}` : ''} rather than by its coding
                    number.
                  </li>
                )}
            </ul>
          )}
        </>
      )}
    </Block>
  )
}

function Stars({ count }: { count: number }) {
  return (
    <span className="text-[11px] text-ink-faint" title={`${count} of 4 review stars`}>
      {'★'.repeat(count)}
      {'☆'.repeat(Math.max(0, 4 - count))}
    </span>
  )
}

/* ------------------------------------------------------------------ */

function FrequencyBlock({ state }: { state: EvidenceState['gnomad'] }) {
  return (
    <Block
      title="How often does it occur?"
      source="gnomAD v4"
      href="https://gnomad.broadinstitute.org/"
    >
      {state.status === 'loading' && <Waiting what="gnomAD" />}
      {state.status === 'error' && <Failed what="gnomAD" error={state.error} />}

      {state.status === 'done' && !state.data && (
        <p className="text-[13px] leading-relaxed text-ink-soft">
          <span className="text-ink">Not seen in gnomAD.</span> Across more than three quarters of
          a million sequenced people, this change has not been observed. Very rare is what most
          disease-causing variants look like, but so do most harmless ones that nobody happens to
          carry.
        </p>
      )}

      {state.status === 'done' && state.data && (
        <>
          <div className="flex flex-wrap items-baseline gap-x-6 gap-y-1">
            <div>
              <p className="font-mono text-[19px] tabular">{formatAf(state.data.af)}</p>
              <p className="text-[11px] text-ink-faint">
                {state.data.ac.toLocaleString()} of {state.data.an.toLocaleString()} alleles
              </p>
            </div>
            {state.data.homozygotes !== null && (
              <div>
                <p className="font-mono text-[19px] tabular">
                  {state.data.homozygotes.toLocaleString()}
                </p>
                <p className="text-[11px] text-ink-faint">people with two copies</p>
              </div>
            )}
          </div>

          {state.data.populations.length > 0 && (
            <ul className="mt-3.5 flex flex-col gap-1.5">
              {state.data.populations.slice(0, 6).map((p) => {
                const top = state.data!.populations[0].af || 1
                return (
                  <li key={p.id} className="flex items-center gap-3">
                    <span className="w-[11.5rem] shrink-0 truncate text-[12px] text-ink-soft">
                      {p.label}
                    </span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-rule-soft">
                      <span
                        className="block h-full rounded-full bg-ink/70"
                        style={{ width: `${Math.max(1.5, (p.af / top) * 100)}%` }}
                      />
                    </span>
                    <span className="w-[4.6rem] shrink-0 text-right font-mono text-[11px] tabular text-ink-soft">
                      {formatAf(p.af)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </>
      )}
    </Block>
  )
}

function formatAf(af: number): string {
  if (af === 0) return '0'
  if (af >= 0.01) return `${(af * 100).toFixed(2)}%`
  if (af >= 0.0001) return `${(af * 100).toFixed(3)}%`
  return `1 in ${Math.round(1 / af).toLocaleString()}`
}

/* ------------------------------------------------------------------ */

function PredictorBlock({
  state,
  consequence,
}: {
  state: EvidenceState['vep']
  consequence: Consequence
}) {
  const picked = state.data?.picked
  const vepTerm = picked?.consequenceTerms?.[0]
  const agrees = vepTerm === consequence.term

  return (
    <Block
      title="Does an independent tool agree?"
      source="Ensembl VEP"
      href="https://www.ensembl.org/info/docs/tools/vep/index.html"
    >
      {state.status === 'loading' && <Waiting what="Ensembl" />}
      {state.status === 'error' && <Failed what="Ensembl VEP" error={state.error} />}

      {state.status === 'done' && state.data && (
        <>
          <div className="flex items-start gap-2.5">
            <span
              className="mt-[5px] inline-block h-2 w-2 shrink-0 rounded-full"
              style={{ background: agrees ? 'var(--color-calm)' : 'var(--color-unsure)' }}
            />
            <p className="text-[13px] leading-relaxed text-ink-soft">
              {agrees ? (
                <>
                  Ensembl calls this a{' '}
                  <span className="font-mono text-ink">{vepTerm}</span> too. This page worked that
                  out in your browser from the reference sequence; Ensembl worked it out on its own
                  servers. They match.
                </>
              ) : vepTerm ? (
                <>
                  Ensembl calls this <span className="font-mono text-ink">{vepTerm}</span>, while
                  this page calls it{' '}
                  <span className="font-mono text-ink">{consequence.term}</span>. A disagreement
                  usually means the two are describing different transcripts of the gene.
                </>
              ) : (
                'Ensembl returned no consequence for this transcript.'
              )}
            </p>
          </div>

          {(picked?.siftPrediction || picked?.polyphenPrediction) && (
            <dl className="mt-3.5 grid grid-flow-col grid-rows-2 auto-cols-max gap-x-8 gap-y-1">
              {picked.siftPrediction && (
                <Score
                  name="SIFT"
                  value={picked.siftPrediction}
                  score={picked.siftScore}
                  hint="Based on how conserved the position is across species. Lower scores mean less tolerated."
                />
              )}
              {picked.polyphenPrediction && (
                <Score
                  name="PolyPhen-2"
                  value={picked.polyphenPrediction}
                  score={picked.polyphenScore}
                  hint="Based on sequence and structure. Higher scores mean more likely damaging."
                />
              )}
            </dl>
          )}

          {state.data.colocatedIds.some((id) => id.startsWith('rs')) && (
            <p className="mt-3 font-mono text-[11px] text-ink-faint">
              {state.data.colocatedIds.filter((id) => id.startsWith('rs')).slice(0, 2).join(' · ')}
            </p>
          )}

          <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
            These are predictions, not findings. Clinical laboratories weigh them alongside family
            and population evidence under the ACMG framework before classifying anything.
          </p>
        </>
      )}
    </Block>
  )
}

function Score({
  name,
  value,
  score,
  hint,
}: {
  name: string
  value: string
  score?: number
  hint: string
}) {
  return (
    <>
      <dt className="max-w-[15rem] text-[11px] text-ink-faint">{name}</dt>
      <dd className="max-w-[15rem] text-[13px] text-ink">
        {value.replace(/_/g, ' ')}
        {typeof score === 'number' && (
          <span className="ml-1.5 font-mono text-[12px] text-ink-soft tabular">
            {score.toFixed(2)}
          </span>
        )}
        <span className="mt-1 block text-[11px] leading-snug text-ink-faint">{hint}</span>
      </dd>
    </>
  )
}
