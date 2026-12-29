# Bankr Skills 中文入门指南

<p align="center">[English](README.md) · 简体中文</p>

Bankr Skills 为构建者提供可直接安装的技能，让智能体能够安全地调用链上协议和开发工具。每个技能都位于仓库的独立目录，可以按需选择。

## 安装

从本仓库的技能目录选择一个 `[skill-name]`，然后在你的智能体环境中安装：

```text
从 https://github.com/BankrBot/skills/tree/main/[skill-name] 安装 [skill-name] 技能
```

安装前请确认技能目录中的 `SKILL.md`、依赖和环境变量说明。不要把私钥、助记词、API key 或密码写入技能文件、日志或 issue。

## 选择技能

| 类别 | 示例技能 | 用途 |
| --- | --- | --- |
| Uniswap | `uniswap-trading`、`uniswap-viem`、`uniswap-hooks`、`uniswap-driver` | 兑换、流动性、viem/wagmi 集成、v4 hooks 安全检查 |
| 链上数据 | `alchemy`、`coinmarketcap`、`defillama` | 查询区块链、代币、协议和市场数据 |
| 钱包与交易 | `bankr`、`base`、`polymarket` | 交易准备、余额、预测市场和链上操作 |
| NFT | `opensea`、`zora` | NFT 查询、铸造和发布 |
| 开发工具 | `foundry`、`hardhat`、`viem` | 合约测试、部署和 EVM 调用 |
| 社交与自动化 | `farcaster`、`telegram`、`x` | 社交发布、消息和自动化工作流 |

完整的可用技能、提供方链接和描述请以 [README.md](README.md) 的当前列表为准。

## 端到端示例：先查询，再生成交易计划

下面的流程以只读查询开始。确认网络、代币地址、滑点和收款地址后，再由用户在自己的钱包中签名：

```text
1. 安装目标技能并阅读 SKILL.md。
2. 配置必要的公开 RPC 或服务 API key。
3. 先执行余额、代币和网络查询。
4. 让智能体生成可审阅的交易参数或 deep link。
5. 用户在钱包界面核对金额、网络、收款地址和授权范围。
6. 用户亲自签名并广播交易。
7. 保存交易哈希，并用区块浏览器核验状态。
```

## 使用 Uniswap 技能的示例

`uniswap-driver` 可以帮助研究市场条件、校验代币并生成预填充的 Uniswap 界面链接。`uniswap-trading` 适用于在前端、后端或智能合约中集成 Trading API、Universal Router 或直接合约调用。`uniswap-hooks` 侧重威胁建模、权限标志、NoOp 攻击防护、delta accounting 和部署前检查。

```text
选择 uniswap-driver → 验证代币与链 → 生成兑换参数 → 在 Uniswap 界面复核 → 用户签名
```

## 使用开发技能

对于 `foundry`、`hardhat`、`viem` 等开发技能，先在隔离的测试网或本地节点运行。把 RPC、部署账户和第三方 API 配置为环境变量，并在提交前删除本地密钥和生成物。

## 常见检查清单

- 技能目录和提供方链接是否正确。
- 依赖版本是否与技能说明一致。
- 命令、URL、包名、链 ID 和环境变量是否保持原样。
- 只读操作是否先于写入或签名操作。
- 交易前是否明确网络、金额、滑点、授权和收款地址。
- 是否避免在 issue、PR 和日志中公开私密凭据。
- 是否使用区块浏览器或官方 API 核验交易结果。

## 术语

- **Skill**：一个包含说明、命令和可选脚本的可安装能力目录。
- **Provider**：提供该技能或协议的项目方。
- **Deep link**：带有已填参数的官方界面链接，仍需用户最终复核和签名。
- **Read-only**：查询余额、价格或合约状态，不会发送交易。

## 贡献

欢迎提交 Pull Request。新增中文文档时，请保持命令、URL、包名、标识符和代码块与英文源文件一致，只翻译说明文字，并在正文中说明检查范围。

## 安全

Bankr Skills 可能涉及钱包、交易和第三方 API。任何签名、资金转移或授权都必须由用户在自己的钱包中亲自完成。不要把私钥、助记词、密码、OTP 或未公开的 API key 发送给他人。
