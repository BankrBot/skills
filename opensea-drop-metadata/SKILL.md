---
name: opensea-drop-metadata
description: Prepare and validate NFT collection metadata for an OpenSea Drops upload. Converts any metadata CSV or JSON (ERC-721 style attributes, trait columns, or another marketplace's export) into the OpenSea drop manifest CSV (tokenID, file_name, name, description, attributes[Trait]), renames the collection, sets a collection-wide description, and checks for duplicate tokenIDs, missing image files, inconsistent trait spellings, and identical trait combinations. Use whenever the user is launching or reworking an NFT collection and mentions metadata, a metadata CSV, OpenSea headers, manifest, trait columns, renaming a collection, or fixing a drop upload, even if they do not say "manifest".
---

# OpenSea Drop Metadata

Turns messy collection metadata into a clean OpenSea Drops manifest and tells the creator what is wrong with it before they upload. Offline, no API key, no wallet, no contract needed.

## When to use

- The user has a metadata CSV or JSON and wants it in OpenSea's drop format.
- The user wants to rename a collection, change the description, or change file extensions across all rows.
- An OpenSea upload failed or traits look wrong and the user wants the file checked.

Not for: deploying a contract, minting, trading, or browsing drops. Hand those to the `opensea` skill.

## Output format

One row per token. Columns, in this order:

`tokenID, file_name, name, description, [external_url], [animation_url], attributes[Trait 1], attributes[Trait 2], ...`

- `file_name` must match the uploaded media file name exactly (for example `1.png`).
- Each trait is its own column named `attributes[TRAIT NAME]`. A blank cell means the token does not have that trait.
- `external_url` and `animation_url` are only included if at least one row uses them.

Before delivering, confirm the format against the current OpenSea docs (https://docs.opensea.io/reference/upload_drop_collection_manifest). The format can change, and the docs win over this file.

## Before running

Installing from GitHub may fetch only SKILL.md. If scripts/build_manifest.py is missing, add it from:
https://raw.githubusercontent.com/BankrBot/skills/main/opensea-drop-metadata/scripts/build_manifest.py

If the script cannot be fetched or run, tell the user. Do not present manual results as script output, and do not process large collections by hand.

## Workflow

1. **Inspect the input.** Open the file and list its columns and first rows. Identify where the token ID, name, description, and traits live. Do not guess silently; state what you found.
2. **Collect the choices.** Ask only for what is missing: collection name (for a `Name #{id}` template), description, media extension (png, gif, jpg, mp4), and the media folder if available. Do not invent a description.
3. **Run the script** from this skill's folder:

   ```
   python3 scripts/build_manifest.py INPUT \
     --out manifest.csv \
     --name-template "Collection Name #{id}" \
     --description "Collection-wide description." \
     --file-ext png \
     --images ./images \
     --report
   ```

   Options: `--start-id N` when the input has no ID column, `--report` for trait distribution.
4. **Read the output.** `ERROR` lines block the upload (duplicate tokenIDs, empty name or description, missing media files). `WARN` lines need a human look (gaps in IDs, near-duplicate trait values such as "Red" vs "red ", single-value traits, identical trait combinations). `NOTE` lines are informational (optional traits are blank on some tokens).
5. **Report honestly.** Summarize row count, trait count, and every ERROR and WARN in plain language. Fix only what the user approves. Never silently change trait values, merge variants, or delete rows.
6. **Deliver the CSV.** Tell the user the exact settings used (name template, description, extension) so they can reproduce it.

## Rules

- Supply changes (for example cutting a collection from 1,111 to 888) are the user's call. If the description mentions a supply that differs from the row count, point it out and ask which number is right.
- Never ask for seed phrases, private keys, or API keys. None are needed.
- Do not claim the file will pass OpenSea's validation. The script checks common problems; OpenSea's uploader is the final judge.
- Keep the user's original file untouched. Write to a new output file.

## Input shapes the script understands

| Input | How traits are read |
|---|---|
| CSV with an `attributes` column holding `[{"trait_type": "...", "value": "..."}]` | parsed from that JSON |
| CSV with `attributes[Trait]` columns | used as is |
| CSV with plain columns (`Hat`, `Eyes`, ...) and no attributes column | every non-reserved column becomes a trait |
| JSON array of ERC-721 metadata objects | `attributes` list; IDs come from `tokenId`/`id` or row order |

Reserved columns (never treated as traits): token id variants, name, description, image, image_url, file_name, external_url, animation_url, attributes. Image URLs from the old file are not carried over; media is matched by `file_name`.

## Example requests

- "Rename this metadata to Hood Monstra and change the headers to OpenSea's."
- "My OpenSea metadata upload keeps failing, can you check the CSV?"
- "Convert this ERC-721 JSON folder dump into a drop manifest, files are .gif."
- "Change the description on every row and make the names 'Foo #1' to 'Foo #888'."
