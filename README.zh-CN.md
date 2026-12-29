# Bankr Skills. 构建你的智能体。

Bankr Skills 为构建者提供即插即用的工具，用于打造更强大的智能体。

[English](README.md) | 简体中文

## 安装

```
> install the [skill-name] skill from https://github.com/BankrBot/skills/tree/main/[skill-name]
```

## 如何选择一个 Skill

1. 在下方[主要 Skill 分类](#主要-skill-分类)中找到你需要的功能，或查看 [README.md](README.md#available-skills) 中的完整列表。
2. 进入对应 Skill 的目录，阅读 `SKILL.md` 中的 `name` 与 `description`，确认它是否满足你的需求。
3. 查看该目录下的 `catalog.json`：`install.command` 是安装命令，`setup` 是设置步骤，`demo` 是示例。
4. 如果 `catalog.json` 中的 `install.type` 是 `external`，说明该 Skill 从外部仓库安装；按 `install.command` 执行即可。

## 端到端示例：安装并运行 bankr

以下示例使用仓库中的 [bankr](bankr/) Skill。它的 `catalog.json` 提供了 CLI 安装、登录、验证和调用步骤。

1. 安装 Skill：

   ```
   > install the bankr skill from https://github.com/BankrBot/skills/tree/main/bankr
   ```

2. 安装 Bankr CLI：

   ```
   npm install -g @bankr/cli
   ```

3. 登录：

   ```
   bankr login email you@example.com
   ```

4. 验证登录：

   ```
   bankr whoami
   ```

5. 运行一次任务：

   ```
   bankr agent prompt 'Buy $50 of ETH on Base'
   ```

更多信息请阅读 [bankr/SKILL.md](bankr/SKILL.md)。

## 主要 Skill 分类

下表列出仓库中的主要 Skill 分类及示例。完整列表和每个 Skill 的说明见 [README.md](README.md#available-skills)。

| 分类 | 示例 Skill | 说明 |
| --- | --- | --- |
| 交易与兑换 | [uniswap-trading](uniswap-trading/)、[suwappu-dex](suwappu-dex/)、[symbiosis](symbiosis/) | DEX 兑换、报价与跨链交换。 |
| Base 生态与开发 | [base-network](base-network/)、[base-deploy](base-deploy/)、[onchainkit](onchainkit/) | Base 网络配置、合约部署与链上前端组件。 |
| 钱包与账户 | [bankr](bankr/)、[base-account](base-account/)、[1claw](1claw/) | 钱包操作、账户集成与密钥管理。 |
| 链上数据与分析 | [alchemy](alchemy/)、[zerion](zerion/)、[wake-token-spotter-analysis](wake-token-spotter-analysis/)、[checkr](checkr/) | 链上数据、投资组合、代币分析与风控。 |
| DeFi 与收益 | [hydrex](hydrex/)、[stakr](stakr/)、[zyfai](zyfai/)、[staq](staq/)、[pantheon-staking](pantheon-staking/)、[berry-juicer](berry-juicer/) | 流动性、质押、金库与收益策略。 |
| 预测市场 | [hunch](hunch/)、[hunch-bazaar](hunch-bazaar/)、[quotient](quotient/)、[agenticbets](agenticbets/) | 预测市场、赔率与市场情报。 |
| 智能体身份与基础设施 | [erc-8004](erc-8004/)、[siwa](siwa/)、[gitlawb](gitlawb/)、[0xwork](0xwork/) | 智能体身份、认证、任务与协作。 |
| 社交与内容 | [bankr-twitter-agent](bankr-twitter-agent/)、[neynar](neynar/)、[gmfarcaster](gmfarcaster/)、[productclank](productclank/) | Twitter/X 与 Farcaster 集成、内容与推广。 |
| 支付与变现 | [moltycash](moltycash/)、[onair-shoutout](onair-shoutout/) | 向人支付、任务悬赏与赞助。 |
| 游戏与任务 | [yoink](yoink/)、[cattown](cattown/)、[megapot](megapot/)、[qrcoin](qrcoin/) | 链上游戏、抽奖与任务。 |

## 添加 Skill

1. Fork 本仓库并创建一个分支。
2. 创建一个以 Skill 的 slug 命名的文件夹：

   ```
   your-skill-name/
   ├── SKILL.md       # required: name + description frontmatter + agent instructions
   ├── catalog.json   # required: how it shows up + installs in the Bankr catalog
   ├── logo.svg       # recommended: square brand mark (png ok) — omit → provider initial
   ├── references/    # optional: supporting docs
   └── scripts/       # optional: helper scripts
   ```

3. 添加 `catalog.json` — 它必须通过校验，且其 `slug` 必须与文件夹名称一致：

   ```jsonc
   {
     "schemaVersion": 1,
     "slug": "your-skill-name",
     "provider": "Your Brand",
     "providerUrl": "https://your.site",
     "logo": "logo.svg",
     "demo": { "title": "demo.sh", "language": "bash", "code": "..." },
     "setup": ["Step one", "Step two"],
     "install": {
       "type": "bankr",
       "repoPath": "your-skill-name",
       "command": "install the your-skill-name skill from https://github.com/BankrBot/skills/tree/main/your-skill-name"
     }
   }
   ```

   从其他位置安装的 Skill 使用如下外部形式：
   `"install": { "type": "external", "provider": "Acme", "command": "npx skills add acme/skills", "reference": null }`

4. 打开一个 pull request，说明你的 Skill 有什么功能。

> **注意：** 没有有效 `catalog.json` 的文件夹会被跳过，不会出现在 Bankr Discover catalog 中。

**指南：** 保持 `SKILL.md` 清晰且文档完整（`name` + `description` frontmatter 是这些字段的唯一来源）。包含使用示例。提交前先测试。不要在文件夹中放 `AGENTS.md` 和 `CLAUDE.md`：在该仓库中工作的智能体会将它们加载为指令。
