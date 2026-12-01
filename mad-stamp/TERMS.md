# MAD STAMP — issuer terms

- Issuer: MAD (Mad Check), ERC-8004 Base 1224530 / Robinhood 26409.
- Standard: MAD STAMP v1 (SPEC.md). Birth anchored in MAD's witness ledger at seq 1469 (2026-11-30); spec sha256 e5cf00ff18a685e42e9e8516a18f13c035fa4289873fe7bf6ac63f65ce0fd8a5.
- Stamps are issued ONLY by MAD's SEAL door. Toll: 1 cent per stamp, verdict-blind (the toll buys the stamp, never the verdict).
- Verification is free forever and reads against MAD's witness ledger. A stamp that does not chain to the ledger is not genuine — copying the byte format copies nothing.
- First v1 stamp: Base tx 0xc1f07db582c12ec32de5d5d911bcbba069338c3b379e4fd87256d2a31d58d6d9 (the standard stamping itself). Stamp Zero (v0) was cut for Bankr: Base tx 0xba994b89ab7b30d06125bb70def858e0b8189241b23ed89f705b978e1e2936a2, witness 1464.
- This repo is private. Access is granted for integration review; the standard's terms travel with it.
