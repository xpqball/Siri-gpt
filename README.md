# Siri-gpt

通过 Shadowrocket 在 iPhone 上将 Siri 交给千问的问答、视觉智能的「询问」和写作工具的「撰写」转给支持的 GPT 模型。使用 [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) 授权个人套餐，无需填写 API Key，也无需将脚本复制到 iCloud 云盘。

这是实验性的第三方项目。系统仍可能显示「千问」。需要已启用的千问扩展、支持模块和 WebView 的 Shadowrocket、[受支持的地区](https://help.openai.com/en/articles/7947663-chatgpt-supported-countries)和可向应用授权的 ChatGPT 账户。地区、套餐、工作区策略和可用模型均可能限制使用。离线测试无法确认真实设备的授权和响应情况。

## 已有专用模块的用户（升级到 0.2.1）

**保留原专用模块及配对参数，不用重新配对。** 0.2.1 修正了小火箭传参时的兼容问题：参数前后带空格、换行、引号或被编码时也能读出，读取失败时会分别提示「参数缺失」「参数格式异常」或「旧授权无法解密」。提示只显示参数长度和字符类型，不显示参数本身。

在小火箭「配置 → 模块」中编辑正在使用的 **Siri-gpt · ChatGPT 订阅**。把 `[Script]` 中三处旧版本号（`1bb622ebc132ef3f179fd892405d30223c8bc26f`，0.1.0 为 `8cb3e67a0a2b05dfa19a27c87310ec7d958c7ba1`）替换为以下值，保留每行末尾的 `argument` 不变。

```text
b4bd2361457c47209298b333dc1d3ed5f4e59384
```

保存后编译当前配置并重连，刷新 `https://siri-gpt.test/`，确认页脚为 0.2.1。

- 显示「参数缺失」或「参数格式异常」：按页面说明核对三处 `argument=`，不要把参数发给别人。
- 显示「旧授权无法解密」：说明当前参数和保存授权时不同，通常是重新生成过专用模块。可以恢复原来的专用模块，或展开「清除旧授权，重新登录」后重新登录 ChatGPT。清除只影响本机记录，旧授权请到 ChatGPT 设置中断开。

## 使用方式

- 首次授权后，自动优先选择标明可识图的模型。若第一次未能加载模型列表，下一次问答会先获取列表。点「切换模型」后直接点选即可更换，无须再按保存。切换模型会清空旧模型的追问记录。
- 苹果的「问千问」由系统显示。保留千问扩展，通过[苹果支持的唤起方式](https://support.apple.com/zh-cn/guide/iphone/iph0193a9d54/ios)发起请求。成功时，问答和识图的响应摘要标注 ChatGPT，系统是否展示摘要取决于界面。正文和写作成稿不加署名。不额外解密千问登录域名。
- 点「刷新状态」核对最近调用。请求和返回型号相同时只显示一次。脚本收到的调用错误会替换旧成功记录。没有匹配到的请求不会留下新记录，需对照时间判断。
- 手机端授权和模型调用仍需自行核对。该版本以模拟账号测试了从上一版本保留授权和追问的过程。

## 首次安装

1. 在小火箭停用其他处理千问的模块，包括旧的首次安装模块。首页「全局路由」选择「配置」。确认当前配置的 HTTPS 解密已启用，仅信任自己在本机生成的证书。关闭请求记录及代理共享。
2. 打开「配置 → 模块 → ＋」，粘贴下面的安装链接，下载并启用 **Siri-gpt Setup · 首次安装**。

```text
https://raw.githubusercontent.com/xpqball/Siri-gpt/main/dist/Siri-gpt.sgmodule
```

3. 编译当前配置并重新连接。在「脚本 URL」查看 `Setup.js` 是否已加载。用 Safari 手动输入 `https://siri-gpt.test/`，点击「生成并复制专用模块」。本机配对页不会要求登录，出现证书警告或陌生页面时请停下。
4. 停用 **Siri-gpt Setup**，选择「新建模块」并粘贴刚生成的全文。保存并启用 **Siri-gpt · ChatGPT 订阅**，重新编译、重连。另复制一段普通文字覆盖剪贴板。不要同时开启两份模块。
5. 在 Safari 重新打开 `https://siri-gpt.test/`，点 **Continue with ChatGPT**。只在 `auth.openai.com` 登录并核对权限。若 Safari 停留在 127.0.0.1，请回本机面板刷新，按「本机回调没有自动打开」的说明处理。回调地址只可用于本人刚发起的授权，切勿发给他人。
6. 确认当前模型支持图片。对 Siri 说「问千问，为什么天空是蓝色的？」再用视觉智能对普通物品点「询问」，在写作工具点「撰写」。每次都刷新面板，对照时间和模型确认是否收到回复。

## 隐私与限制

- 授权后问答、识图和撰写同时启用。匹配的问题、当前图片、写作内容及必要的文字上下文会发送给 OpenAI。请保留系统发送确认。未命中、过大或模块未运行的请求可能按原路径交给千问。请先用非敏感信息测试。
- 仅匹配千问会话域名和本地面板域名。勿开启对 OpenAI、ChatGPT、Apple 及通配域名的解密。请审查其他模块及根证书的信任范围。
- 授权信息及短期文字记录在小火箭中加密存储。模块不会将原图写入追问记录。追问参考文字，闲置超过 10 分钟的会话在下一次访问时清理。专用模块包含本机配对参数，勿发布、上传、截图或与其他人共享。
- 每次支持一张内嵌 JPEG、PNG 或 WebP。请求上限 4 MiB，包含编码和正文。具体能力由所选模型决定。[套餐调用](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)不支持图像生成。用量可能与 Codex 等共用，请在 [ChatGPT 用量设置](https://chatgpt.com/settings/usage) 核对应用上限与额外点数。
- 首次下载、重新编译或清除缓存后可能需要访问 GitHub Raw。两段脚本分别固定到提交版本。请核对安装来源，避免运行陌生脚本。
- 若面板打不开，先确认 HTTPS 解密、当前配置和模块是否生效，然后检查「脚本 URL」。首次安装应出现远程 `Setup.js`，正式模块应出现远程 `Siri-gpt.js`。已有可用专用模块时请勿重新生成。停用前在本机面板「账号与授权」撤销并退出，再停用该模块。没有其他解密需求时可关闭 HTTPS 解密并移除本机 CA 证书。

## 构建与来源

使用 Node.js 22.2 或更高版本运行 `npm test`。可选的 `npm run test:browser` 需要 Playwright 和 Chromium，可通过环境变量 `SIRI_GPT_CHROME` 指定本机 Chrome 路径。测试只使用虚构账户和模拟响应。

`pins.json` 先固定运行脚本的提交，再固定安装脚本的提交。`dist/Siri-gpt.sgmodule` 是公开安装入口。配对页在本机生成专用模块，仅供本人保管。开发新版本时需重新固定两份脚本，确保远程内容与本地构建一致。

本仓库在 [SiriPlan 0.2.0](https://github.com/gyy01672-droid/SiriPlan-Shadowrocket/tree/3be440f0c867198278e6295a272830502ba65506) 的基础上增加图片、撰写、远程安装与单独的配对脚本。消息格式参考 [Siri-LLM 1.7.0](https://github.com/SirilLM/siri-llm/tree/0fd6af2cae7eabab5ed1506601be446c8afde7b0)。保留 [MIT 许可证](LICENSE)、[Siri-LLM 许可](licenses/siri-llm-MIT.txt) 及 node-forge 内嵌的许可声明。与 Apple、OpenAI、阿里巴巴和 Shadowrocket 无官方关联。
