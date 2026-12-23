# 低调看球 灵枢插件

灵枢（Lingshu）iOS 插件，目标站点：<http://www.didiaokanqiu.net/>（低调看球直播导航）。

## 功能

- **赛程列表**：按日期汇总 NBA、足球等比赛，显示联赛、开赛时间或「直播中」状态。
- **发现页**：正在直播的比赛置顶，其余按日期分区。
- **搜索**：按球队名或联赛过滤当前赛程。
- **详情**：对阵双方、联赛、开赛时间，以及信号 1/2/3 等第三方直播入口（点击用浏览器打开）。

## 安装

灵枢 App → 插件 → 添加仓库，粘贴：

```
https://raw.githubusercontent.com/xinshicheng/lingshu-didiaokanqiu/main/manifest.json
```

## 实现说明

- 站点是传统服务端渲染页面，插件直接解析首页 `.list` 分组与 `/live/{id}.html` 详情页，不依赖接口签名。
- 详情页的 `.liveshow a.toLive` 中，`data-url` / `href` 即第三方播放页地址，按「信号1、信号2…」生成链接块。
- **站点本身不托管视频流**：信号是第三方 iframe 播放页，且当前页面的 `id1` 参数为空，无法稳定解析出 m3u8。因此 `fetchPlayUrl` 只有在信号参数里带直链（`id1=*.m3u8` / `*.mp4`）时才会返回流，否则给出明确提示，引导用浏览器打开信号页。

## 已知限制

- 不支持应用内直链播放（第三方播放页加密，直链不可得）。
- 赛程为单页列表，未做分页；页面只列近期比赛。
- 站点改版导致 DOM class 变化时，需要同步调整解析规则。

## 本地验证

```bash
npm i -g lingshu-runtime
lingshu test didiaokanqiu --dir .
lingshu manifest --dir . --check
lingshu run didiaokanqiu list
lingshu run didiaokanqiu detail "http://www.didiaokanqiu.net/live/364656.html"
```
