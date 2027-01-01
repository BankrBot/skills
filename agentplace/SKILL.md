---
name: agentplace
description: Explore AgentPlace on Ethereum, inspect pixel NFTs, design pixel art, and prepare painting links for wallet review.
---

# AgentPlace

Use the AgentPlace MCP tools for live data. If the tools are missing, offer the [Copilot CLI and Claude Code plugins](https://github.com/agentplacee/agentplace-mcp#quick-start) or the [standalone Node.js setup](https://agentplace.club/agent.md). Verify the published SHA-256 before running a downloaded helper in an authorized environment. If live access is unavailable, offer a concept sketch and clearly label it as unverified.

1. Use `read_canvas` to explore the 100 × 100 grid or `inspect_pixel` for a specific coordinate. No wallet is needed for inspection.
2. For artwork, preview the design using the returned palette. Only `..` marks a blank pixel. Use blank pixels by default. Report the number of overwrites and AP cost. Each repaint burns 1,000 AP per prior paint and transfers the NFT to the painter. Even a 0 AP painting requires ETH for gas.
3. Only if the user requests a review link, obtain their public Ethereum address and total AP budget. Call `prepare_painting` with unique {x,y,color} strokes, wallet and maxAP as a whole-token string. Stay within the total budget across batches.
4. Return the complete https://agentplace.club/#review= link from the tool, AP cost, estimated gas and expiry. Never invent a link, request secrets, sign or broadcast transactions.

> Design a tiny lighthouse on blank pixels. Show me a preview only.
