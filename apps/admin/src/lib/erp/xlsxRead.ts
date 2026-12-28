// Reads the first sheet of an .xlsx file into rows of text, without a spreadsheet library: an .xlsx is a zip of XML files.
// Decompression is passed in, so the browser can use its built-in DecompressionStream and tests can use Node's zlib.
// Old binary .xls files are not zips; the caller asks for the file to be saved as .xlsx or CSV instead.

export type InflateRaw = (data: Uint8Array) => Promise<Uint8Array>

const decoder = new TextDecoder()

function u16(bytes: Uint8Array, at: number): number {
  return bytes[at] | (bytes[at + 1] << 8)
}

function u32(bytes: Uint8Array, at: number): number {
  return (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0
}

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length > 4 && u32(bytes, 0) === 0x04034b50
}

// Lists the files in the zip from its central directory, and returns a reader for any one of them.
async function openZip(bytes: Uint8Array, inflateRaw: InflateRaw) {
  let end = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (u32(bytes, i) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end < 0) throw new Error('This file is not a readable Excel workbook.')

  const count = u16(bytes, end + 10)
  let at = u32(bytes, end + 16)
  const entries = new Map<string, { method: number; size: number; offset: number }>()
  for (let n = 0; n < count && u32(bytes, at) === 0x02014b50; n++) {
    const method = u16(bytes, at + 10)
    const size = u32(bytes, at + 20)
    const nameLength = u16(bytes, at + 28)
    const extraLength = u16(bytes, at + 30)
    const commentLength = u16(bytes, at + 32)
    const offset = u32(bytes, at + 42)
    entries.set(decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)), { method, size, offset })
    at += 46 + nameLength + extraLength + commentLength
  }

  return async function read(name: string): Promise<string | null> {
    const entry = entries.get(name)
    if (!entry) return null
    const local = entry.offset
    const start = local + 30 + u16(bytes, local + 26) + u16(bytes, local + 28)
    const data = bytes.subarray(start, start + entry.size)
    if (entry.method === 0) return decoder.decode(data)
    if (entry.method === 8) return decoder.decode(await inflateRaw(data))
    throw new Error('This Excel file uses a compression this reader does not support. Save it again as .xlsx or CSV.')
  }
}

const unescapeXml = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')

// A1-style column letters to a zero-based index: A → 0, Z → 25, AA → 26.
function columnIndex(ref: string): number {
  let index = 0
  for (const ch of ref.replace(/\d+/g, '')) index = index * 26 + ch.charCodeAt(0) - 64
  return index - 1
}

export async function readXlsxRows(bytes: Uint8Array, inflateRaw: InflateRaw): Promise<string[][]> {
  const read = await openZip(bytes, inflateRaw)

  const sharedXml = (await read('xl/sharedStrings.xml')) ?? ''
  const shared = [...sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => unescapeXml([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join('')))

  // The first sheet in the workbook's order, found through the workbook's relationships.
  const workbook = (await read('xl/workbook.xml')) ?? ''
  const rels = (await read('xl/_rels/workbook.xml.rels')) ?? ''
  const firstId = /<sheet\b[^>]*\br:id="([^"]+)"/.exec(workbook)?.[1]
  const target = firstId ? new RegExp(`<Relationship\\b[^>]*Id="${firstId}"[^>]*Target="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${firstId}"`).exec(rels)?.[1] : null
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`) : 'xl/worksheets/sheet1.xml'
  const sheet = (await read(sheetPath)) ?? (await read('xl/worksheets/sheet1.xml'))
  if (!sheet) throw new Error('The workbook has no sheet to read.')

  const rows: string[][] = []
  for (const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = []
    for (const c of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = c[1]
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1]
      const type = /\bt="([^"]+)"/.exec(attrs)?.[1]
      const raw = /<v>([\s\S]*?)<\/v>/.exec(c[2] ?? '')?.[1]
      const inline = /<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/.exec(c[2] ?? '')?.[1]
      const value = type === 's' ? shared[Number(raw)] ?? '' : type === 'inlineStr' ? unescapeXml(inline ?? '') : raw !== undefined ? unescapeXml(raw) : ''
      const index = ref ? columnIndex(ref) : cells.length
      while (cells.length < index) cells.push('')
      cells[index] = value.trim()
    }
    if (cells.some((value) => value !== '')) rows.push(cells)
  }
  return rows
}

// The browser's own decompression, used on the statement page.
export const browserInflateRaw: InflateRaw = async (data) => {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}
