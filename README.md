# siri-gpt

通过 Shadowrocket 在 iPhone 上将 Siri 交给千问的问答、视觉智能的「询问」和写作工具的「撰写」转给支持的 GPT 模型。使用 [Sign in with ChatGPT](https://developers.openai.com/siwc/token-sharing-open-source) 授权个人套餐，无需填写 API Key，也无需将脚本复制到 iCloud 云盘。

这是实验性的第三方项目。系统仍可能显示「千问」。需要已启用的千问扩展、支持模块和 WebView 的 Shadowrocket、[受支持的地区](https://help.openai.com/en/articles/7947663-chatgpt-supported-countries)和可向应用授权的 ChatGPT 账户。地区、套餐、工作区策略和可用模型均可能限制使用。离线测试无法确认真实设备的授权和响应情况。

## 安装

1. 在小火箭停用其他处理千问的模块。首页「全局路由」选择「配置」。确认当前配置的 HTTPS 解密已启用，只信任自己在本机生成的证书。关闭请求记录及代理共享。
2. 打开「配置 → 模块 → ＋」，粘贴下面的地址，下载并启用 **siri-gpt · ChatGPT 订阅**。

```text
https://raw.githubusercontent.com/xpqball/siri-gpt/main/dist/siri-gpt.sgmodule
```

3. 连接后用 Safari 打开 `https://siri-gpt.test/`。页面会提示「参数缺失」，并在本机生成一串 64 位配对参数。复制它。
4. 回到「配置 → 模块」，点 **siri-gpt · ChatGPT 订阅** →「编辑参数」，粘贴到「配对参数」，保存并重新连接。
5. 刷新 `https://siri-gpt.test/`，点 **Continue with ChatGPT**，只在 `auth.openai.com` 登录。登录后 Safari 会跳到 `127.0.0.1` 并提示无法连接，这是正常的：复制那一页的完整地址，回到面板粘贴，点「完成登录」。返回地址只能用于你刚发起的这次登录，不要发给别人。
6. 对 Siri 说「问千问，为什么天空是蓝色的？」，再用视觉智能对普通物品点「询问」，在写作工具点「撰写」。刷新面板，在「最近问答」里核对问题、回答和模型。

## 升级

在「配置 → 模块」里更新 **siri-gpt · ChatGPT 订阅**。配对参数保存在「编辑参数」里，更新模块不会丢失，也不用重新登录。

**从 0.2.x 迁移：** 0.2.x 的专用模块把参数写在三处 `argument=` 后面。先复制那串参数，再按上面的第 2 步添加新模块，在「编辑参数」里填同一串，然后删除旧的「Siri-gpt · ChatGPT 订阅」专用模块和「Siri-gpt Setup · 首次安装」。参数相同就能保留原来的登录。

页面提示的含义：

- 「参数缺失」：还没在「编辑参数」里填写，页面会给出一串新生成的参数。
- 「参数格式异常」：填的不是 64 位数字和小写字母 a～f。页面只显示长度和字符类型，不显示参数本身。
- 「旧授权无法解密」：现在的参数和登录时用的不同。填回原来的参数，或者展开「清除旧授权，重新登录」。清除只影响本机记录，旧授权请到 ChatGPT 设置中断开。

## 使用方式

- 首次授权后，自动优先选择标明可识图的模型。若第一次未能加载模型列表，下一次问答会先获取列表。点「切换模型」后直接点选即可更换。
- 苹果的「问千问」由系统显示。保留千问扩展，通过[苹果支持的唤起方式](https://support.apple.com/zh-cn/guide/iphone/iph0193a9d54/ios)发起请求。成功时，问答和识图的响应摘要标注 ChatGPT，系统是否展示摘要取决于界面。正文和写作成稿不加署名。不额外解密千问登录域名。
- 面板「最近问答」列出最近 20 次的问题和回答（不含图片），最新的在最上面，并显示模型和 tokens。失败的调用会显示原因。同一段 Siri 对话 10 分钟内的追问会参考这些记录。
- 设置有问题时，Siri 只会说一句「siri-gpt 设置有问题，请在 Safari 打开 siri-gpt.test 查看」，详细原因在面板里。
- 每台手机只保留一个 ChatGPT 账号。用另一个账号登录会替换原来的账号。

## 快捷指令：不说「问千问」也能问

Siri 只有在你说「问千问」时才会把问题交给千问扩展，这一步由系统决定，模块改不了。想跳过它，可以用快捷指令直接把问题发给 siri-gpt，回答会被读出来。用的仍是面板里登录的 ChatGPT 套餐，不需要 API Key。

1. 用 Safari 打开 `https://siri-gpt.test/`，展开「快捷指令（不用说「问千问」）」，复制网址和密钥。密钥由配对参数算出，换了配对参数要更新快捷指令里的密钥。
2. 打开「快捷指令」App，点右上角 ＋，名称填「问GPT」。
3. 添加「听写文本」，语言选中文（中国大陆）。
4. 添加「获取 URL 内容」，网址填 `https://siri-gpt.test/ask`。展开后方法选 POST，请求体选 JSON，添加两个文本字段：`q` 的值选变量「听写文本」，`key` 的值粘贴密钥。
5. 添加「朗读文本」，内容选「URL 的内容」。想同时看文字，可以再加一个「显示结果」。
6. 设置 → 辅助功能 → 触控 → 轻点背面 → 轻点两下，选「问GPT」。有操作按钮的机型也可以在设置 → 操作按钮里选这个快捷指令。也可以说「嘿 Siri，问GPT」。

10 分钟内连续用快捷指令提问，会接着上一轮对话回答。问答同样会记进面板的「最近问答」。只有带正确密钥、且不是网页发出的请求才会被处理。

## 隐私与限制

- 授权后问答、识图和撰写同时启用。匹配的问题、当前图片、写作内容及必要的文字上下文会发送给 OpenAI。请保留系统发送确认。未命中、过大或模块未运行的请求可能按原路径交给千问。请先用非敏感信息测试。
- 仅匹配千问会话域名和本地面板域名。勿开启对 OpenAI、ChatGPT、Apple 及通配域名的解密。请审查其他模块及根证书的信任范围。
- 授权信息和最近 20 条问答文字在小火箭中加密存储，密钥来自你填写的配对参数。问答只在本机面板显示，可随时清除，退出时自动清除。不保存原图。配对参数只在「编辑参数」里，勿发布、截图或与其他人共享。
- 每次支持一张内嵌 JPEG、PNG 或 WebP。请求上限 4 MiB，包含编码和正文。具体能力由所选模型决定。[套餐调用](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)不支持图像生成。用量可能与 Codex 等共用，请在 [ChatGPT 用量设置](https://chatgpt.com/settings/usage) 核对应用上限与额外点数。
- 首次下载、更新模块或清除缓存后需要访问 GitHub Raw。模块里的脚本地址固定到某次提交，更新模块才会换到新版本。请核对安装来源，避免运行陌生脚本。
- 若面板打不开，先确认 HTTPS 解密、当前配置和模块是否生效，然后在「脚本 URL」检查远程 `siri-gpt.js` 是否已加载。停用前在本机面板「账号与授权」撤销并退出，再停用该模块。没有其他解密需求时可关闭 HTTPS 解密并移除本机 CA 证书。

## 构建与来源

使用 Node.js 22.2 或更高版本运行 `npm test`。可选的 `npm run test:browser` 需要 Playwright 和 Chromium，可通过环境变量 `SIRI_GPT_CHROME` 指定本机 Chrome 路径。测试只使用虚构账户和模拟响应。

发布时先提交运行脚本 `dist/siri-gpt.js`，再把这次提交写进 `pins.json` 并重新构建，生成固定该提交的 `dist/siri-gpt.sgmodule`。这个模块是唯一的安装入口，不含任何配对参数。

本仓库在 [SiriPlan 0.2.0](https://github.com/gyy01672-droid/SiriPlan-Shadowrocket/tree/3be440f0c867198278e6295a272830502ba65506) 的基础上增加图片、撰写和远程安装。消息格式参考 [Siri-LLM 1.7.0](https://github.com/SirilLM/siri-llm/tree/0fd6af2cae7eabab5ed1506601be446c8afde7b0)。保留 [MIT 许可证](LICENSE)、[Siri-LLM 许可](licenses/siri-llm-MIT.txt) 及 node-forge 内嵌的许可声明。与 Apple、OpenAI、阿里巴巴和 Shadowrocket 无官方关联。
