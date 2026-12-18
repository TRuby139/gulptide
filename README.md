# 吞潮 GULPTIDE

剪纸风的大鱼吃小鱼，原创角色、关卡和配乐。纯 HTML + Canvas + Web Audio，没有依赖，不用构建。

在线玩：https://truby139.github.io/gulptide/

也可以下载后双击 `index.html`。手机请横屏。

## 操作

| | 电脑 | 手机 |
|---|---|---|
| 移动 | 滑鼠，或 WASD / 方向键 | 屏幕任意处按下推摇杆 |
| 冲刺 | 左键 / Shift | 冲 |
| 吸气 | 按住右键 / 空格 | 按住「吸」 |
| 暂停 | Esc | 右上角按钮 |

`M` 静音，`H` 显示判定框。

## 文件

- `js/config.js`：所有数值（速度、判定、鱼、关卡）
- `js/sim.js`：游戏逻辑，不依赖浏览器
- `js/art.js`：鱼和道具的矢量画法
- `js/sprites.js`：贴图缓存和海景
- `js/audio.js`：音效和配乐
- `js/game.js`：主循环、输入、HUD、菜单

## 开发

```
node test/serve.js          # 本地预览 http://localhost:8765
node --test test/sim.test.js
node test/bot.js 12         # 机器人试玩，估算各关难度
```

## 素材

咬合声 `assets/bite.wav` 由仓库作者提供，`js/bite.js` 由它生成。其余画面、音效和配乐都由代码生成。

## 声明

本作是受《Feeding Frenzy》等“大鱼吃小鱼”游戏启发的同类玩法小游戏，与该作及其发行方没有任何关系。游戏名、角色、美术、关卡、配乐和代码均为原创。《Feeding Frenzy》是其权利人的商标。
