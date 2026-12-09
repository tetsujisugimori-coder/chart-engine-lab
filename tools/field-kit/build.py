"""Create a new fixed-source Windows/iPhone package. Requires Git and Python 3.10+."""
import argparse
import hashlib
import io
import json
import shutil
import subprocess
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("kind", choices=("ui", "ui-next", "design"))
    parser.add_argument("ref")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    here = Path(__file__).resolve().parent
    repository = here.parent.parent
    args.output.mkdir(parents=True, exist_ok=True)
    kit = args.output / "package"
    site = kit / "site"
    site.mkdir(parents=True)

    def git(*command):
        return subprocess.check_output(("git", "-C", str(repository), *command))

    head = git("rev-parse", f"{args.ref}^{{commit}}").decode().strip()
    tree = git("rev-parse", f"{head}^{{tree}}").decode().strip()
    ui = args.kind.startswith("ui")
    paths = ("studio", "src") if ui else ("src", "research")
    with ZipFile(io.BytesIO(git("archive", "--format=zip", head, *paths))) as archive:
        for source in archive.infolist():
            if not source.is_dir() and Path(source.filename).suffix in {".mjs", ".js", ".css", ".html"}:
                if (ui or source.filename.startswith(("src/", "research/design-studio/"))) and not source.filename.endswith("/verify.mjs"):
                    archive.extract(source, site)
    if ui:
        for name in ("field.html", "field.mjs"):
            shutil.copyfile(here / name, site / name)
    entry = "field.html" if ui else "research/design-studio/index.html"
    manifest = {"version": 1, "profile": args.kind, "head": head, "tree": tree, "entry": entry,
                "kitFiles": {name: hashlib.sha256((here / name).read_bytes()).hexdigest()
                             for name in (("serve.py", "field.html", "field.mjs") if ui else ("serve.py",))},
                "files": {p.relative_to(site).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                          for p in sorted(site.rglob("*")) if p.is_file()}}
    (site / "build.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    shutil.copyfile(here / "serve.py", kit / "serve.py")
    manual = """# 起動と試験
WindowsでZIPを新しいフォルダーへ展開します。Python 3.10以上が必要です。
START-LOCAL.cmd で起動します。終了は黒い画面で Ctrl+C を押します。
iPhoneと同じ信頼できるWi-Fiで試す場合は START-LAN.cmd を使います。
Windowsの ipconfig に出るWi-FiのIPv4を入力し、表示されたURLをiPhone Safariで開きます。
LANは合成データで試験します。外部転送や公開設定は不要です。HTTPでは一部のクリップボードAPIに制限があります。
既存の画面・設定を閉じる必要はありません。8765番ポートを使用中なら先にこのパッケージの旧サーバーを終了します。

"""
    manual += ("入口から4案を別タブで開きます。各案は同じ初期値です。課題を切り替えて計測し、結果JSONを保存します。\n"
               if ui else "標準版と比較版を表示します。用途・種類を切り替え、設定JSONや画像を保存します。\n")
    (kit / "READ-ME.md").write_text(manual, encoding="utf-8")
    for name, flags in (("LOCAL", "--open"), ("LAN", "--lan")):
        cmd = '@echo off\nsetlocal\ncd /d "%~dp0"\n'
        if name == "LAN":
            cmd += 'ipconfig\nset "chartLan="\nset /p "chartLan=Windows Wi-Fi IPv4: "\nif not defined chartLan exit /b 1\n'
        cmd += ('where py >nul 2>nul\nif errorlevel 1 (\n'
                f'  python serve.py {flags}\n) else (\n  py -3 serve.py {flags}\n)\npause\n')
        (kit / f"START-{name}.cmd").write_bytes(cmd.replace("\n", "\r\n").encode("ascii"))
    names = {"ui": "V2-Field-Kit", "ui-next": "V3-UI-Candidate", "design": "Design-Studio-Research"}
    filename = f"Chart-{names[args.kind]}-{head[:8]}.zip"
    with ZipFile(args.output / filename, "x", ZIP_DEFLATED) as archive:
        for path in sorted(kit.rglob("*")):
            if path.is_file():
                archive.write(path, path.relative_to(kit))
    print(args.output / filename)


if __name__ == "__main__":
    main()
