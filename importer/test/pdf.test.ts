import { describe, expect, it } from 'vitest'

import { readPdf } from '../src/pdf'

/** A one-page PDF: a plain word, a bold word and a line across the page. */
function pdf(): Uint8Array {
  const content =
    'BT /F1 12 Tf 50 700 Td (plain) Tj ET BT /F2 12 Tf 50 680 Td (heavy) Tj ET 40 660 m 560 660 l S'
  const font = (name: string) => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} >>`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    font('Helvetica'),
    font('Helvetica-Bold'),
  ]
  let out = '%PDF-1.4\n'
  const offsets = objects.map((o, i) => {
    const at = out.length
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
    return String(at).padStart(10, '0')
  })
  const xref = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map((o) => `${o} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`
  return new TextEncoder().encode(out)
}

describe('readPdf', () => {
  it('says what is bold and finds the lines across the page', async () => {
    const { items, rules } = await readPdf(pdf())
    expect(items.map((i) => [i.str, i.bold])).toEqual([
      ['plain', false],
      ['heavy', true],
    ])
    expect(rules).toEqual([{ page: 1, y: 660 }])
  })
})
