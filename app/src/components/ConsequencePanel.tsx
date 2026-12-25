import { aa, lastExonJunction, type Consequence, type GeneModel } from '../lib/genetics'

const TERM_LABEL: Record<string, string> = {
  synonymous_variant: 'Silent',
  missense_variant: 'Missense',
  stop_gained: 'Premature stop',
  stop_lost: 'Stop lost',
  start_lost: 'Start lost',
  frameshift_variant: 'Frameshift',
  inframe_deletion: 'In-frame deletion',
  inframe_insertion: 'In-frame insertion',
}

/** How much of the protein survives, as a share of normal. */
function survival(c: Consequence) {
  if (c.referenceLength === 0) return 0
  return Math.max(0, Math.min(1, c.mutantLength / c.referenceLength))
}

interface Props {
  gene: GeneModel
  consequence: Consequence
}

export function ConsequencePanel({ gene, consequence }: Props) {
  const share = survival(consequence)
  const junction = lastExonJunction(gene)
  const silent = consequence.term === 'synonymous_variant'

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <h2 className="font-serif text-[22px] leading-tight">
          {TERM_LABEL[consequence.term] ?? consequence.term}
        </h2>
        <code className="font-mono text-[15px] text-ink-soft">{consequence.hgvsProtein}</code>
      </div>

      <p className="max-w-[62ch] text-[14px] leading-relaxed text-ink-soft">
        {consequence.summary}
      </p>

      {/* A swap is only a fair picture when exactly one residue is exchanged.
          After a frameshift every residue downstream is different, so drawing
          one pair would suggest a far smaller change than actually happened. */}
      {consequence.refAminoAcid &&
        consequence.altAminoAcid &&
        !silent &&
        !consequence.frameshift && (
          <div className="flex items-stretch gap-3">
            <ResidueCard code={consequence.refAminoAcid} caption="Normally" />
            <div className="flex items-center text-ink-faint">→</div>
          <ResidueCard code={consequence.altAminoAcid} caption={`At position ${consequence.residue}`} />
          </div>
        )}

      {/* How much protein is left. */}
      <div>
        <div className="flex items-baseline justify-between gap-4">
          <h3 className="text-[13px] text-ink-soft">Length of the protein made</h3>
          <span className="font-mono text-[13px] tabular">
            {consequence.mutantLength} / {consequence.referenceLength} aa
            {consequence.lengthChange !== 0 && (
              <span className={consequence.lengthChange < 0 ? 'text-signal' : 'text-signal-up'}>
                {' '}
                ({consequence.lengthChange > 0 ? '+' : ''}
                {consequence.lengthChange})
              </span>
            )}
          </span>
        </div>
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-rule-soft">
          <div
            className="h-full rounded-full transition-[width] duration-500 ease-out"
            style={{
              width: `${share * 100}%`,
              background: share < 0.5 ? 'var(--color-base-t)' : 'var(--color-ink)',
            }}
          />
        </div>
      </div>

      {/* The decay verdict, with its arithmetic shown. */}
      {consequence.nmd.predicted !== null && (
        <div
          className="rounded-sm border-l-2 bg-paper p-4"
          style={{
            borderColor: consequence.nmd.predicted
              ? 'var(--color-base-t)'
              : 'var(--color-rule)',
          }}
        >
          <h3 className="font-serif text-[15px]">
            {consequence.nmd.predicted
              ? 'The transcript is predicted to be destroyed'
              : 'The transcript escapes destruction'}
          </h3>
          <p className="mt-1.5 max-w-[60ch] text-[13px] leading-relaxed text-ink-soft">
            {consequence.nmd.reason}
          </p>
          {junction !== null && consequence.nmd.distance !== null && (
            <dl className="mt-3 grid grid-flow-col grid-rows-2 auto-cols-max gap-x-7 gap-y-0.5 font-mono text-[12px] tabular">
              <Fact label="Last exon junction" value={`c.${junction}`} />
              <Fact
                label="New stop at"
                value={`codon ${(consequence.nmd.lastJunction ?? 0) >= 0 ? Math.ceil((junction - consequence.nmd.distance + 2) / 3) : '—'}`}
              />
              <Fact
                label="Distance"
                value={`${consequence.nmd.distance} nt`}
              />
              <Fact label="Threshold" value="50 nt" />
            </dl>
          )}
          <p className="mt-3 text-[12px] leading-relaxed text-ink-faint">
            This is the 50–55 nucleotide rule, not a measurement. Whether a given transcript is
            really degraded is decided in the cell, and some escape.
          </p>
        </div>
      )}

      {consequence.newTail && consequence.newTail.length > 0 && (
        <div>
          <h3 className="text-[13px] text-ink-soft">
            What the ribosome reads after the shift
          </h3>
          <p className="mt-2 max-w-full break-all font-mono text-[13px] leading-relaxed">
            <span className="text-ink-faint">…{consequence.mutantPeptide.slice(Math.max(0, consequence.residue - 6), consequence.residue - 1)}</span>
            <span className="bg-[#f3eddc] text-ink">{consequence.newTail}</span>
            <span className="text-signal">{consequence.nmd.predicted !== null ? ' ■' : ''}</span>
          </p>
          <p className="mt-2 text-[12px] text-ink-faint">
            {consequence.newTail.length} residues of sequence the gene was never meant to make,
            then a stop.
          </p>
        </div>
      )}
    </section>
  )
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <>
      <dt className="font-sans text-[11px] text-ink-faint">{label}</dt>
      <dd>{value}</dd>
    </>
  )
}

const CLASS_TINT: Record<string, string> = {
  hydrophobic: '#e8edf5',
  polar: '#e6f0ea',
  acidic: '#fae8e5',
  basic: '#e9e6f5',
  special: '#f5efe2',
  stop: '#f0f2ef',
}

function ResidueCard({ code, caption }: { code: string; caption: string }) {
  const info = aa(code)
  return (
    <div
      className="min-w-[8.5rem] rounded-sm px-3.5 py-3"
      style={{ background: CLASS_TINT[info.cls] ?? '#f0f2ef' }}
    >
      <p className="text-[11px] text-ink-faint">{caption}</p>
      <p className="mt-1 font-serif text-[20px] leading-tight">{info.name}</p>
      <p className="mt-0.5 font-mono text-[12px] text-ink-soft">
        {info.three} · {info.cls}
      </p>
    </div>
  )
}
