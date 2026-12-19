/**
 * Client-side pre-checks before a file is parsed (usability, not security: the server re-validates everything it receives).
 * The zip central directory is read directly (no extra dependency) to reject oversized or malformed .docx files
 * before `mammoth` unpacks them. Limits follow docs/architecture/EXAM_IMPORT.md section 4.5 (ASSUMPTION values).
 */
import { ImportFileError } from './referenceJson'

export const MAX_DOCX_BYTES = 10 * 1024 * 1024
export const MAX_JSON_BYTES = 2 * 1024 * 1024
export const MAX_ZIP_ENTRIES = 500
export const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024
export const MAX_DOCUMENT_XML_BYTES = 10 * 1024 * 1024

export function checkJsonFile(file: { name: string; size: number }): void {
  if (!/\.json$/i.test(file.name)) throw new ImportFileError('file_not_json')
  if (file.size > MAX_JSON_BYTES) throw new ImportFileError('file_too_large', { max: '2 MB' })
}

/** Throws ImportFileError when the file is not a plausible, bounded .docx. */
export function checkDocx(name: string, buffer: ArrayBuffer): void {
  if (!/\.docx$/i.test(name)) throw new ImportFileError('file_not_docx')
  if (buffer.byteLength > MAX_DOCX_BYTES) throw new ImportFileError('file_too_large', { max: '10 MB' })

  const view = new DataView(buffer)
  const bytes = new Uint8Array(buffer)
  // End of central directory record: signature 0x06054b50 within the last 64 KB + 22 bytes.
  let eocd = -1
  for (let i = buffer.byteLength - 22; i >= Math.max(0, buffer.byteLength - 22 - 65535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i
      break
    }
  }
  if (eocd < 0) throw new ImportFileError('docx_invalid')
  const entries = view.getUint16(eocd + 10, true)
  const cdSize = view.getUint32(eocd + 12, true)
  const cdOffset = view.getUint32(eocd + 16, true)
  if (entries > MAX_ZIP_ENTRIES) throw new ImportFileError('docx_too_many_entries', { max: MAX_ZIP_ENTRIES })
  if (cdOffset + cdSize > buffer.byteLength) throw new ImportFileError('docx_invalid')

  const decoder = new TextDecoder()
  const names = new Set<string>()
  let total = 0
  let pos = cdOffset
  for (let i = 0; i < entries; i++) {
    if (pos + 46 > buffer.byteLength || view.getUint32(pos, true) !== 0x02014b50) throw new ImportFileError('docx_invalid')
    const size = view.getUint32(pos + 24, true)
    const nameLen = view.getUint16(pos + 28, true)
    const extraLen = view.getUint16(pos + 30, true)
    const commentLen = view.getUint16(pos + 32, true)
    const entryName = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen))
    names.add(entryName)
    total += size
    if (entryName === 'word/document.xml' && size > MAX_DOCUMENT_XML_BYTES) throw new ImportFileError('docx_too_big_unpacked')
    if (total > MAX_UNCOMPRESSED_BYTES) throw new ImportFileError('docx_too_big_unpacked')
    pos += 46 + nameLen + extraLen + commentLen
  }
  if (!names.has('[Content_Types].xml') || !names.has('word/document.xml')) throw new ImportFileError('docx_invalid')
}
