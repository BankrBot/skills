#!/usr/bin/env python3
"""Convert NFT metadata (CSV or JSON) into an OpenSea Drops manifest CSV and validate it.

Standard library only. Usage:
  python3 build_manifest.py INPUT [--out manifest.csv] [--name-template "Name #{id}"]
         [--description "..."] [--file-ext png] [--images DIR] [--start-id 1] [--report]

Output columns: tokenID, file_name, name, description, [external_url], [animation_url],
then one `attributes[TRAIT]` column per trait.
"""
import argparse
import csv
import json
import os
import re
import sys
from collections import Counter, OrderedDict

ID_KEYS = ("tokenid", "token_id", "id", "edition", "token")
RESERVED = {
    "tokenid", "token_id", "id", "edition", "token", "name", "description",
    "image", "image_url", "file_name", "filename", "external_url",
    "animation_url", "attributes",
}
ATTR_COL = re.compile(r"^attributes\[(.+)\]$", re.IGNORECASE)


def norm(s):
    return re.sub(r"\s+", " ", str(s)).strip().lower()


def parse_attr_list(raw):
    """Standard ERC-721 attributes: [{"trait_type": "X", "value": "Y"}, ...]."""
    out = OrderedDict()
    for a in raw:
        if not isinstance(a, dict) or "trait_type" not in a:
            continue
        out[str(a["trait_type"]).strip()] = "" if a.get("value") is None else str(a["value"]).strip()
    return out


def normalize(item, idx, start_id, warnings):
    """item: dict with arbitrary keys. Returns a normalized record."""
    lower = {str(k).strip().lower(): v for k, v in item.items()}
    orig = {str(k).strip().lower(): k for k in item}

    token_id = None
    for k in ID_KEYS:
        v = lower.get(k)
        if v not in (None, ""):
            try:
                token_id = int(float(str(v)))
            except ValueError:
                warnings.append(f"row {idx + 1}: id '{v}' is not a number")
            break
    if token_id is None:
        token_id = start_id + idx

    traits = OrderedDict()
    has_attr_json = False
    attrs = lower.get("attributes")
    if isinstance(attrs, list):
        has_attr_json = True
        traits.update(parse_attr_list(attrs))
    elif isinstance(attrs, str) and attrs.strip().startswith("["):
        try:
            traits.update(parse_attr_list(json.loads(attrs)))
            has_attr_json = True
        except json.JSONDecodeError:
            warnings.append(f"row {idx + 1}: 'attributes' is not valid JSON")
    for lk, v in lower.items():
        m = ATTR_COL.match(orig[lk])
        if m:
            has_attr_json = True
            traits[m.group(1).strip()] = "" if v is None else str(v).strip()
    if not has_attr_json:
        for lk, v in lower.items():
            if lk not in RESERVED:
                traits[str(orig[lk]).strip()] = "" if v is None else str(v).strip()

    return {
        "id": token_id,
        "name": (lower.get("name") or "").strip() if isinstance(lower.get("name"), str) else "",
        "description": (lower.get("description") or "").strip() if isinstance(lower.get("description"), str) else "",
        "file_name": (lower.get("file_name") or lower.get("filename") or "").strip()
        if isinstance(lower.get("file_name") or lower.get("filename") or "", str) else "",
        "external_url": (lower.get("external_url") or "").strip() if isinstance(lower.get("external_url"), str) else "",
        "animation_url": (lower.get("animation_url") or "").strip() if isinstance(lower.get("animation_url"), str) else "",
        "has_image_col": bool(lower.get("image") or lower.get("image_url")),
        "traits": traits,
    }


def load(path, start_id, warnings):
    if path.lower().endswith(".json"):
        with open(path, encoding="utf-8-sig") as f:
            data = json.load(f)
        if isinstance(data, dict):
            data = data.get("tokens") or data.get("items") or list(data.values())
        rows = data
    else:
        with open(path, encoding="utf-8-sig", newline="") as f:
            rows = list(csv.DictReader(f))
    return [normalize(r, i, start_id, warnings) for i, r in enumerate(rows)]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("input")
    ap.add_argument("--out", default="opensea_manifest.csv")
    ap.add_argument("--name-template", help='e.g. "My Collection #{id}"')
    ap.add_argument("--description", help="Collection-wide description (overrides per-row)")
    ap.add_argument("--file-ext", default="png", help="Extension for generated file_name (default png)")
    ap.add_argument("--images", help="Folder of media files; checks every file_name exists")
    ap.add_argument("--start-id", type=int, default=1, help="First tokenID if the input has no id column")
    ap.add_argument("--report", action="store_true", help="Print trait distribution")
    args = ap.parse_args()

    warnings, errors, notes = [], [], []
    recs = load(args.input, args.start_id, warnings)
    if not recs:
        sys.exit("ERROR: input has no rows")

    ext = args.file_ext.lstrip(".")
    for r in recs:
        if args.name_template:
            r["name"] = args.name_template.replace("{id}", str(r["id"]))
        if args.description:
            r["description"] = args.description
        if not r["file_name"]:
            r["file_name"] = f"{r['id']}.{ext}"

    # --- validation ---
    ids = [r["id"] for r in recs]
    dup = [i for i, c in Counter(ids).items() if c > 1]
    if dup:
        errors.append(f"duplicate tokenIDs: {dup[:10]}")
    sid = sorted(ids)
    gaps = [x for x in range(sid[0], sid[-1] + 1) if x not in set(ids)]
    if gaps:
        warnings.append(f"tokenIDs not contiguous, {len(gaps)} gaps (first: {gaps[:10]})")
    for r in recs:
        if not r["name"]:
            errors.append(f"tokenID {r['id']}: empty name")
        if not r["description"]:
            errors.append(f"tokenID {r['id']}: empty description")
    fn = [r["file_name"] for r in recs]
    dupf = [f for f, c in Counter(fn).items() if c > 1]
    if dupf:
        warnings.append(f"duplicate file_name values: {dupf[:5]}")
    if args.images:
        missing = [r["file_name"] for r in recs if not os.path.isfile(os.path.join(args.images, r["file_name"]))]
        if missing:
            errors.append(f"{len(missing)} file_name(s) not found in {args.images} (first: {missing[:5]})")

    trait_names = []
    for r in recs:
        for t in r["traits"]:
            if t not in trait_names:
                trait_names.append(t)
    if any("[" in t or "]" in t for t in trait_names):
        warnings.append("a trait name contains [ or ] which can break the attributes[...] header")
    dist = {t: Counter(r["traits"].get(t, "") for r in recs) for t in trait_names}
    for t, c in dist.items():
        variants = {}
        for v in c:
            variants.setdefault(norm(v), set()).add(v)
        bad = [sorted(s) for s in variants.values() if len(s) > 1]
        if bad:
            warnings.append(f"trait '{t}' has near-duplicate values (case/space): {bad[:3]}")
        if len([v for v in c if v != ""]) == 1 and len(recs) > 1:
            warnings.append(f"trait '{t}' has only one distinct value, it adds no rarity")
        blanks = c.get("", 0)
        if blanks:
            notes.append(f"trait '{t}' is blank on {blanks} token(s) (fine for optional traits)")
    combos = Counter(tuple(r["traits"].get(t, "") for t in trait_names) for r in recs)
    dupc = sum(c - 1 for c in combos.values() if c > 1)
    if dupc:
        warnings.append(f"{dupc} token(s) share an identical trait combination with another token")
    if any(r["has_image_col"] for r in recs):
        warnings.append("input has an image/image_url column; the manifest does not use it, media is matched by file_name")

    # --- write ---
    recs.sort(key=lambda r: r["id"])
    cols = ["tokenID", "file_name", "name", "description"]
    if any(r["external_url"] for r in recs):
        cols.append("external_url")
    if any(r["animation_url"] for r in recs):
        cols.append("animation_url")
    cols += [f"attributes[{t}]" for t in trait_names]
    with open(args.out, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(cols)
        for r in recs:
            row = [r["id"], r["file_name"], r["name"], r["description"]]
            if "external_url" in cols:
                row.append(r["external_url"])
            if "animation_url" in cols:
                row.append(r["animation_url"])
            row += [r["traits"].get(t, "") for t in trait_names]
            w.writerow(row)

    print(f"Wrote {args.out}: {len(recs)} rows, {len(trait_names)} traits")
    print(f"Columns: {', '.join(cols)}")
    for e in errors:
        print(f"ERROR: {e}")
    for wmsg in warnings:
        print(f"WARN: {wmsg}")
    for n in notes:
        print(f"NOTE: {n}")
    if args.report:
        for t, c in dist.items():
            top = ", ".join(f"{v or '(blank)'}={n}" for v, n in c.most_common(8))
            print(f"[{t}] {len(c)} values: {top}")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
