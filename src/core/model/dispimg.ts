/**
 * WPS 单元格内嵌图(DISPIMG)的中性纯函数落点(model 层,零依赖)。
 *
 * `dispImgId` 是 DISPIMG 公式的**派生属性**:凡是 `=DISPIMG("id",n)` 形态的公式,
 * 其 id 都可从公式里抽出。解析器(cell-image-parser)与写入层(mutations.inferCell)
 * 共用此函数,保证"写入 DISPIMG 公式必带 dispImgId"是同一套规则、单一真相源。
 */

/** 从单元格公式里抽 DISPIMG id;非 DISPIMG 返 undefined。 */
export function dispImgIdOf(formula: string | undefined): string | undefined {
  if (!formula || formula.indexOf('DISPIMG') < 0) return undefined
  const m = /DISPIMG\s*\(\s*"([^"]+)"/i.exec(formula)
  return m ? m[1] : undefined
}
