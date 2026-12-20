# 展示衬线字体子集说明 (`heluo-display-semibold-subset.woff2`)

- **族名**：`Heluo Display Subset`
- **字重**：SemiBold (`wght = 600`)，由可变字体实例化为静态轮廓
- **源字体**：`Noto Serif SC` Variable Font（思源宋体可变版）
- **开源许可**：[SIL Open Font License 1.1 (OFL-1.1)](https://scripts.sil.org/OFL)
- **子集范围**：覆盖 [01-tokens.css](../../styles/01-tokens.css) `@font-face` 中 `unicode-range` 所声明的全站前台显示标题、副标题、印签、3D/图文详情、文创与预约凭证的去重中文汉字与中文排印标点（显式剔除被 `unicode-range` 屏蔽的冗余拉丁字符），并纳入后端 Flyway 迁移 SQL 与 Java 初始化种子内的所有馆藏、专题、展项及商品标题汉字。
- **预算红线**：`<= 120,000 B`（安全目标 `<= 115,000 B`），且管理后台工作台 `.admin-workspace` 已统一切换至无衬线 `var(--font-body)`。

## 复现构建步骤

在仓库根目录执行（需 Python `fontTools` 与 `brotli`）：

```powershell
python frontend/scripts/build-display-font-subset.py --dry-run
python frontend/scripts/build-display-font-subset.py
```
