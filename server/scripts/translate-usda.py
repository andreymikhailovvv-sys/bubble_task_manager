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
    parser.add_argument("--install-model", action="store_true")
    parser.add_argument("--smoke-test", action="store_true")
    parser.add_argument("--expected-count", type=int)
    args = parser.parse_args()
    if args.food_csv.resolve() == args.output_csv.resolve():
        parser.error("output must be a separate file")
    from argostranslate import package
    def direct_model(p):
        return p.from_code == "en" and p.to_code == "ru" and getattr(p, "type", "translate") == "translate"
    if args.install_model and not any(direct_model(p) for p in package.get_installed_packages()):
        package.update_package_index()
        model = next((p for p in package.get_available_packages() if direct_model(p)), None)
        if model is None:
            parser.error("English to Russian translation model unavailable")
        package.install_from_path(model.download())

    # Load the translation graph only after installation, not before.
    from argostranslate import translate, settings
    installed = [p for p in package.get_installed_packages() if direct_model(p)]
    if not installed:
        parser.error("install the English to Russian translation package first")
    print("Installed EN-RU packages:", [(p.package_version, str(p.package_path)) for p in installed], flush=True)
    print("Argos chunk type:", settings.chunk_type, flush=True)
    clear = getattr(translate.get_installed_languages, "cache_clear", None)
    if clear:
        clear()
    languages = translate.get_installed_languages()
    source = next((lang for lang in languages if lang.code == "en"), None)
    target = next((lang for lang in languages if lang.code == "ru"), None)
    translator = source.get_translation(target) if source and target else None
    if translator is None:
        raise RuntimeError("EN-RU package is installed but Argos did not create a translation route; check the logged chunk type and installed model")
    # Fail before touching output if the model cannot actually translate.
    import re
    sample = translator.translate("Pasta, cooked").strip()
    if not re.search(r"[А-Яа-яЁё]", sample):
        raise RuntimeError("EN-RU smoke test did not return Russian text: " + repr(sample))
    print("EN-RU smoke test passed:", sample, flush=True)
    if args.smoke_test:
        return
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
                if len(done) % 500 == 0:
                    print(f"Translated {len(done)} names", flush=True)
    if args.expected_count is not None and len(done) != args.expected_count:
        raise RuntimeError(f"Expected {args.expected_count} translations, got {len(done)}")
    print(f"Translated names: {len(done)}")

if __name__ == "__main__":
    main()
