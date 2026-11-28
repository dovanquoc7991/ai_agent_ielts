export interface LegalSection {
  id: string
  /** Includes the number, e.g. "1. Introduction". */
  heading: string
  /** Paragraphs of plain text. `{site_name}` is replaced at render time. */
  body: string[]
}

export interface LegalDocument {
  title: string
  /** Meta description; `{site_name}` is replaced at render time. */
  seoDescription?: string
  intro?: string
  sections: LegalSection[]
}
