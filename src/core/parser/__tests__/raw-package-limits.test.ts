import { describe, expect, it } from 'vitest'
import { strToU8, zipSync } from 'fflate'
import { openPackage } from '../raw-xml'

const bytes = () => Uint8Array.from(zipSync({
  'a.xml': strToU8('<root>&amp;&quot;</root>'),
  'b.xml': strToU8('<root>Second</root>'),
})).buffer

describe('workbook package limits', () => {
  it('reads ordinary parts and preserves predefined XML escaping', () => {
    expect(openPackage(bytes()).parse('a.xml')).toEqual({ root: '&"' })
  })

  it.each([
    [{ maxArchiveBytes: 16 }, 'compressed'],
    [{ maxEntryBytes: 16 }, 'entry'],
    [{ maxTotalBytes: 32 }, 'total'],
    [{ maxEntries: 1 }, 'count'],
  ] as const)('rejects a normal small archive that is larger than the configured %s', (limits, error) => {
    expect(() => openPackage(bytes(), limits)).toThrow(error)
  })
})
