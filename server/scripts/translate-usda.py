"""Optional offline name translation. Requires an installed Argos en->ru model.
Does not read nutrition values or use any API. Resume using the existing CSV.
"""
import argparse
import csv
from pathlib import Path

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("food_csv", type=Path)
    parser.add_argument("output_csv", type=Path)
    args = parser.parse_args()
    if args.food_csv.resolve() == args.output_csv.resolve():
        parser.error("output must be a separate file")
    from argostranslate import translate
    languages = translate.get_installed_languages()
    source = next((lang for lang in languages if lang.code == "en"), None)
    target = next((lang for lang in languages if lang.code == "ru"), None)
    if not source or not target:
        parser.error("install an English to Russian Argos model first")
    translator = source.get_translation(target)
    done = set()
    if args.output_csv.exists() and args.output_csv.stat().st_size:
        with args.output_csv.open(encoding="utf-8-sig", newline="") as existing:
            done = {r["fdc_id"] for r in csv.DictReader(existing) if r.get("name_ru")}
    with args.food_csv.open(encoding="utf-8-sig", newline="") as src, args.output_csv.open("a", encoding="utf-8", newline="") as dst:
        writer = csv.DictWriter(dst, fieldnames=["fdc_id", "name_ru"])
        if dst.tell() == 0:
            writer.writeheader()
        for row in csv.DictReader(src):
            if row["data_type"] != "sr_legacy_food" or row["fdc_id"] in done:
                continue
            result = translator.translate(row["description"]).strip()
            if result:
                writer.writerow({"fdc_id": row["fdc_id"], "name_ru": result})
                dst.flush()
                done.add(row["fdc_id"])
    print(f"Translated names: {len(done)}")

if __name__ == "__main__":
    main()
