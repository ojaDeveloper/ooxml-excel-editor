import { existsSync } from 'node:fs'
import { dirname, relative, resolve } from 'node:path'
import ts from 'typescript'

/** Emitted declarations are ESM even when their source imports were resolved by a bundler. */
export function declarationSpecifiers(path: string, content: string, srcDir: string, outDir: string): string {
  const ast = ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true)
  const sourceDir = resolve(srcDir, relative(outDir, dirname(path)))
  const changes: { start: number; end: number; specifier: string }[] = []
  const visit = (node: ts.Node) => {
    const literal = ts.isImportDeclaration(node) || ts.isExportDeclaration(node) ? node.moduleSpecifier
      : ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) ? node.argument.literal
      : undefined
    if (literal && ts.isStringLiteral(literal) && /^\.\.?\//.test(literal.text)) {
      const spec = literal.text
      const target = resolve(sourceDir, spec)
      const file = ['.ts', '.tsx', '.d.ts'].some(ext => existsSync(target + ext)) ||
        (spec.endsWith('.vue') && existsSync(target))
      const dir = ['index.ts', 'index.tsx', 'index.d.ts'].some(entry => existsSync(resolve(target, entry)))
      const next = file ? spec + '.js' : dir ? spec + '/index.js' : spec
      if (next !== spec) changes.push({ start: literal.getStart(ast) + 1, end: literal.getEnd() - 1, specifier: next })
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
  for (const { start, end, specifier } of changes.reverse()) content = content.slice(0, start) + specifier + content.slice(end)
  return content
}
