# 设计资产

使用 Product Design 流程与内置 ImageGen 工具，未使用 CLI/API 回退。

- `design-reference.png`：第二套“大字预览与底部三栏”方案，按用户要求修订为 macOS 浅色磨砂、原生交通灯、柔和圆角与 Apple 蓝。
- `../build/icon.png`：项目图标原始 PNG，1024×1024；`icon.icns` 与 `icon.ico` 为原生打包格式。均已保存到项目，无运行时外部图片依赖。

## 图标最终提示词

Use case: logo-brand. Create a production-quality macOS desktop application icon for a Chinese local font subsetting utility named 字简, matching a light frosted glass macOS app. One centered rounded-square app tile, 1024 by 1024 canvas, transparent pixels outside the tile. Tile occupies about 88 percent of canvas with balanced transparent margins, native macOS continuous rounded corners. Elegant translucent milky ice-blue glass material, delicate white rim highlight, very subtle depth and soft shadow. In the center a single large beautifully rendered dark ink Chinese serif character '字', crisp and optically balanced, small deliberate Apple-blue (#007AFF) typographic corner accent or cut at lower right to suggest carefully trimmed type. Character must be exactly 字. No other text, no labels, no mockup, no surrounding scenery, no device, no gradients outside icon, no complex illustration, no busy decorative objects. Professional refined typography tool, restrained native icon aesthetic, readable at 32px.
