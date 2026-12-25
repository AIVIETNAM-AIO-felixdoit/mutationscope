/**
 * Sources. Every rule the engine applies and every database it reads is listed
 * here, and the interface links to this list rather than asking to be trusted.
 */

export interface Reference {
  id: string
  kind: 'method' | 'database' | 'history' | 'tool'
  authors: string
  title: string
  where: string
  url: string
  /** What this tool actually takes from it. */
  usedFor: string
}

export const REFERENCES: Reference[] = [
  {
    id: 'hgvs',
    kind: 'method',
    authors: 'den Dunnen JT, Dalgleish R, Maglott DR, Hart RK, Greenblatt MS, McGowan-Jordan J, Roux A-F, Smith T, Antonarakis SE, Taschner PEM',
    title: 'HGVS recommendations for the description of sequence variants: 2016 update',
    where: 'Human Mutation, 2016',
    url: 'https://varnomen.hgvs.org/',
    usedFor:
      'The notation this tool reads and writes, for both coding changes (c.) and protein changes (p.).',
  },
  {
    id: 'nmd',
    kind: 'method',
    authors: 'Nagy E, Maquat LE',
    title:
      'A rule for termination-codon position within intron-containing genes: when nonsense affects RNA abundance',
    where: 'Trends in Biochemical Sciences, 1998',
    url: 'https://pubmed.ncbi.nlm.nih.gov/9644970/',
    usedFor:
      'The 50–55 nucleotide rule used to decide whether a premature stop codon triggers nonsense-mediated decay.',
  },
  {
    id: 'ensembl',
    kind: 'database',
    authors: 'Ensembl, EMBL-EBI',
    title: 'Ensembl REST API',
    where: 'rest.ensembl.org',
    url: 'https://rest.ensembl.org/',
    usedFor:
      'Reference coding sequences, exon structure and translated proteins for every gene in this tool.',
  },
  {
    id: 'vep',
    kind: 'tool',
    authors: 'McLaren W, Gil L, Hunt SE, Riat HS, Ritchie GRS, Thormann A, Flicek P, Cunningham F',
    title: 'The Ensembl Variant Effect Predictor',
    where: 'Genome Biology, 2016',
    url: 'https://www.ensembl.org/info/docs/tools/vep/index.html',
    usedFor:
      'An independent annotation of each variant, shown beside this tool’s own result so the two can be compared.',
  },
  {
    id: 'mane',
    kind: 'database',
    authors: 'Morales J, Pujar S, Loveland JE, Astashyn A, Bennett R, Berry A, et al.',
    title: 'A joint NCBI and EMBL-EBI transcript set for clinical genomics and research',
    where: 'Nature, 2022',
    url: 'https://www.ncbi.nlm.nih.gov/refseq/MANE/',
    usedFor:
      'Background on why one agreed transcript per gene matters. This tool works from the Ensembl canonical transcript and records the matching RefSeq accession, which is the MANE Select transcript for these genes; coding positions are always stated against the transcript named on screen.',
  },
  {
    id: 'clinvar',
    kind: 'database',
    authors: 'Landrum MJ, Lee JM, Benson M, Brown GR, Chao C, Chitipiralla S, et al.',
    title: 'ClinVar: improving access to variant interpretations and supporting evidence',
    where: 'Nucleic Acids Research, 2018',
    url: 'https://www.ncbi.nlm.nih.gov/clinvar/',
    usedFor:
      'Clinical classifications submitted by laboratories, looked up live for the exact variant on screen.',
  },
  {
    id: 'gnomad',
    kind: 'database',
    authors: 'Chen S, Francioli LC, Goodrich JK, Collins RL, Kanai M, Wang Q, et al.',
    title: 'A genomic mutational constraint map using variation in 76,156 human genomes',
    where: 'Nature, 2024',
    url: 'https://gnomad.broadinstitute.org/',
    usedFor:
      'How often each variant is seen across ancestry groups, from gnomAD v4.',
  },
  {
    id: 'alphafold',
    kind: 'database',
    authors: 'Jumper J, Evans R, Pritzel A, Green T, Figurnov M, Ronneberger O, et al.',
    title: 'Highly accurate protein structure prediction with AlphaFold',
    where: 'Nature, 2021',
    url: 'https://alphafold.ebi.ac.uk/',
    usedFor: 'The predicted three-dimensional structure shown for each protein.',
  },
  {
    id: 'afdb',
    kind: 'database',
    authors: 'Varadi M, Anyango S, Deshpande M, Nair S, Natassia C, Yordanova G, et al.',
    title: 'AlphaFold Protein Structure Database',
    where: 'Nucleic Acids Research, 2022',
    url: 'https://alphafold.ebi.ac.uk/',
    usedFor:
      'The per-residue confidence scores (pLDDT) read from each model and shown beside the highlighted residue.',
  },
  {
    id: 'sift',
    kind: 'tool',
    authors: 'Ng PC, Henikoff S',
    title: 'SIFT: predicting amino acid changes that affect protein function',
    where: 'Nucleic Acids Research, 2003',
    url: 'https://sift.bii.a-star.edu.sg/',
    usedFor: 'A conservation-based prediction for missense changes, returned through VEP.',
  },
  {
    id: 'polyphen',
    kind: 'tool',
    authors: 'Adzhubei IA, Schmidt S, Peshkin L, Ramensky VE, Gerasimova A, Bork P, Kondrashov AS, Sunyaev SR',
    title: 'A method and server for predicting damaging missense mutations',
    where: 'Nature Methods, 2010',
    url: 'http://genetics.bwh.harvard.edu/pph2/',
    usedFor: 'A structure and sequence based prediction for missense changes, returned through VEP.',
  },
  {
    id: 'acmg',
    kind: 'method',
    authors: 'Richards S, Aziz N, Bale S, Bick D, Das S, Gastier-Foster J, et al.',
    title:
      'Standards and guidelines for the interpretation of sequence variants: a joint consensus recommendation of ACMG and AMP',
    where: 'Genetics in Medicine, 2015',
    url: 'https://pubmed.ncbi.nlm.nih.gov/25741868/',
    usedFor:
      'The framework behind the classifications ClinVar reports, and the reason this tool does not produce one of its own.',
  },
  {
    id: 'dbsnp',
    kind: 'database',
    authors: 'Sherry ST, Ward MH, Kholodov M, Baker J, Phan L, Smigielski EM, Sirotkin K',
    title: 'dbSNP: the NCBI database of genetic variation',
    where: 'Nucleic Acids Research, 2001',
    url: 'https://www.ncbi.nlm.nih.gov/snp/',
    usedFor:
      'The rs identifiers used to match a variant across databases that number transcripts differently.',
  },
  {
    id: 'ingram',
    kind: 'history',
    authors: 'Ingram VM',
    title:
      'A specific chemical difference between the globins of normal and sickle-cell anaemia haemoglobin',
    where: 'Nature, 1956',
    url: 'https://www.nature.com/articles/178792a0',
    usedFor:
      'The work that first tied a human disease to a single amino acid, which is the change HBB opens on.',
  },
  {
    id: 'pauling',
    kind: 'history',
    authors: 'Pauling L, Itano HA, Singer SJ, Wells IC',
    title: 'Sickle cell anemia, a molecular disease',
    where: 'Science, 1949',
    url: 'https://pubmed.ncbi.nlm.nih.gov/15395398/',
    usedFor: 'The paper that introduced the idea of a molecular disease.',
  },
  {
    id: '3dmol',
    kind: 'tool',
    authors: 'Rego N, Koes D',
    title: '3Dmol.js: molecular visualization with WebGL',
    where: 'Bioinformatics, 2015',
    url: 'https://3dmol.csb.pitt.edu/',
    usedFor: 'Rendering the protein structure in the browser.',
  },
]

export const referencesByKind = (kind: Reference['kind']) =>
  REFERENCES.filter((r) => r.kind === kind)
