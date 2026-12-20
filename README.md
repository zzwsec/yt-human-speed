# 网速转换

YouTube 网页版油猴脚本。将连接速度从 `Kbps` 换算为 `KB/s`、`MB/s` 或 `GB/s`，显示在播放器右上角。

**[安装脚本](#安装)** · [查看源码][source] · [反馈问题][issues]

![播放器右上角显示 5.52 MB/s，详细统计信息中保留原值 45231 Kbps](./preview.png)

右键视频，选择 **详细统计信息**（Stats for nerds）查看原值。图中开启了「网络活动换算」。

## 安装

1. 安装一个脚本管理器，如 [Tampermonkey](https://www.tampermonkey.net/)、[Violentmonkey](https://violentmonkey.github.io/) 或 [脚本猫](https://docs.scriptcat.org/)。
2. [从 GitHub 安装脚本][install]，确认后刷新视频页。

也可以在油猴中新建脚本，用 [yt-human-speed.user.js][source] 的完整内容替换默认模板并保存。

## 设置

在 YouTube 视频页打开脚本管理器，找到 **网速转换**。点击菜单项即可切换，设置自动保存。

| 菜单项 | 说明 |
| --- | --- |
| 网速角标 | 默认开启。关掉角标后，统计面板仍保留换算结果 |
| 角标位置 | 右上角（默认）或底部控制栏 |
| 网络活动换算 | 在 `Network Activity` 旁显示换算后的 `MB` 或 `GB`，默认关闭 |
| 中文标题和日期 | 将统计项名称改为中文，日期按 `年-月-日` 排列，默认关闭 |
| 显示诊断参数 | 默认开启。关闭后隐藏 `Mystery Text` 及其续行 |

悬浮角标在 Shorts 中移到左上角，全屏时隐藏。切换到 **底部控制栏** 后，全屏时移动鼠标就能看到网速。

## 常见问题

<details>
<summary>角标上的数字和颜色代表什么？</summary>

数字来自 YouTube 估算的连接速度（`Connection Speed`）。视频暂时停止下载时，角标仍可能有读数。

圆点只表示速度区间。低于 0.8 MB/s 为橙色，达到 0.8 MB/s 变蓝，达到 3 MB/s 变绿。

</details>

<details>
<summary>脚本会额外测速吗？</summary>

不会。角标每秒读取一次播放器数据。暂停播放、切到后台或角标隐藏时停止定时读取。打开统计面板后，角标直接使用面板读数。

</details>

<details>
<summary>Region 一栏的地区码从哪里来？</summary>

打开统计面板时，脚本向当前 YouTube 域名请求 `/sw.js_data`，不携带 Cookie。30 秒内重复打开不会再次请求。

返回 `CN` 时会标红。查询失败时改用页面地区，例如 `JP（页面）`，两处都读不到时显示 `—`。地区码仅供参考，不能单凭它确定出口 IP 的位置。

</details>

[install]: https://raw.githubusercontent.com/zzwsec/yt-human-speed/main/yt-human-speed.user.js
[source]: ./yt-human-speed.user.js
[issues]: https://github.com/zzwsec/yt-human-speed/issues
