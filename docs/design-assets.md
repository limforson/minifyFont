# 设计资产

使用 Product Design 流程与内置 ImageGen 工具，未使用 CLI/API 回退。

- `design-reference.png`：第二套“大字预览与底部三栏”方案，按用户要求修订为 macOS 浅色磨砂、原生交通灯、柔和圆角与 Apple 蓝。
- `../build/icon.png`：项目图标原始 PNG，1024×1024；`icon.icns` 与 `icon.ico` 为原生打包格式。均已保存到项目，无运行时外部图片依赖。

## 应用图标

采用第二款方案，浅冰蓝色磨砂玻璃底，中央为深色粗黑体「字」，左上角和右下角各有一枚蓝色裁切标记。

macOS 图标由 16、32、128、256、512 点及对应的双倍分辨率 PNG 组成，用 `iconutil -c icns build/icon.iconset -o build/icon.icns` 打包。重新生成后应检查 Finder 列表使用的 16 和 32 像素图标。
