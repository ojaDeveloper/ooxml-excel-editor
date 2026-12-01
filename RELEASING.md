# 发布检查清单

公开包名是 `ooxml-excel-editor`。修复分支可以先验证和打包；未经确认不升版本、不发布。

## 1. 验证发布分支

在干净检出使用 Node 20.19+（20.x）、22.13+（22.x）或 24+。运行：

```bash
npm ci
npm run typecheck
npm test
npx playwright install chromium
npm run test:e2e
npm run build
npm run test:package
```

`test:package` 会生成并安装 tarball，不会发布。它检查 Vue 3、React、Vue 2.6.12 和框架无关入口的运行时导出与 TypeScript 声明。CI 另用 Node 18 验证同一个 tarball 的 `/core` 解析和导出；Node 18 的消费兼容性不等于支持用它开发本仓库。

## 2. 确认发布范围

- 检查 `package.json`、`package-lock.json` 和 [CHANGELOG.md](./CHANGELOG.md) 的目标版本一致，变更均在本次发布范围内。
- 用 `npm pack --dry-run` 检查产物：四个 JS 入口及类型、`style.css`、`vue2.css`、懒加载 chunks、README 和许可证。
- 对比 `npm view ooxml-excel-editor@<version> version --registry https://registry.npmjs.org/`，确认目标版本尚未发布。

## 3. 发布与验证

收到发布确认后，用已配置的 npm 授权运行 `npm publish --registry https://registry.npmjs.org/`。`prepublishOnly` 会再次构建。发布后用 `npm view` 确认版本和 dist-tag，再在干净消费者项目安装该版本。

- [CI](./.github/workflows/ci.yml) 运行三套壳的浏览器回归以及打包消费验证。
- [在线 Demo](./.github/workflows/deploy-demo.yml) 随 `main` 推送部署；GitHub Pages 与 npm 发布是两个独立流程。
