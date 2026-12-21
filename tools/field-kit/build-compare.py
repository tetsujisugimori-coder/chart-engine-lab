"""Build a three-version comparison kit with the field form and verified local server."""
import argparse
import hashlib
import io
import json
import re
import shutil
import subprocess
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

HERE = Path(__file__).resolve().parent
BASELINES = {"v2": "06ec74303275383e5789596f5b8ca8ad43848913",
             "v3": "4bd5fcbe5f1798fa77bd17cf5c288731f9822bce"}
EXTENSIONS = {".css", ".html", ".js", ".mjs"}
MANUAL = """# Chart 実機比較試験
WindowsでZIPを展開し、Python 3.10以上が利用できる状態で START-LOCAL.cmd を開きます。
iPhoneではギャラリアで START-LAN.cmd を開き、一覧のWi-Fi欄にあるIPv4を入力します。
同じ家庭内Wi-Fiに接続したiPhoneのSafariで、画面に出たURLを開きます。
LAN試験は合成データを使用し、サーバーは Ctrl+C で終了します。
比較フォームの版・画面と、開いた編集タブの版・画面を揃えてください。

結果は1課題ごとに記録し、試験結果JSONをファイルへ保存してください。
復帰するときは同じZIPの比較フォームに試験結果JSONを読み込みます。
連続測定は同じ課題でも別の行として残ります。別端末・別タブの記録は別ファイルで保全してください。
ローカル保存を利用できない場合もJSONで再開できます。OSがSafariを再読み込みした場合は記録してください。

iPhoneのスクリーンショットはサイドボタン＋音量上、Windowsは Win+Shift+S です。
不具合報告には試験結果JSON、課題ID、端末・OS・ブラウザー版、再現手順、期待・実際の挙動、
参照画像のファイル名を添えてください。例  v4-F06-Safari-01.png。
配布ZIPのSHA-256はZIPの隣に出力される .sha256 ファイルで確認できます。
"""


def checksum(data):
    return hashlib.sha256(data).hexdigest()


def object_id(value):
    if not re.fullmatch("[0-9a-f]{40}", value):
        raise ValueError("Expected a full 40-character Git object ID")
    return value


def safe_path(name):
    path = PurePosixPath(name)
    return (len(path.parts) > 1 and path.parts[0] in {"src", "studio"}
            and not path.is_absolute() and ".." not in path.parts
            and "\\" not in name and path.as_posix() == name
            and path.suffix in EXTENSIONS)


def from_git(repository, revision):
    def git(*args):
        return subprocess.check_output(("git", "-C", str(repository), *args))

    head = object_id(git("rev-parse", "--verify", f"{revision}^{{commit}}").decode().strip())
    tree = object_id(git("rev-parse", f"{head}^{{tree}}").decode().strip())
    with ZipFile(io.BytesIO(git("archive", "--format=zip", head, "studio", "src"))) as archive:
        files = {name: archive.read(name) for name in archive.namelist() if safe_path(name)}
    return head, tree, files


def from_snapshot(snapshot, expected_head):
    # Connector fallback for environments with GitHub source reads but no Git remote credentials.
    # The snapshot is the GitHub fixed-tree inventory together with the corresponding raw Git blobs.
    manifest = json.loads((snapshot / "snapshot.json").read_text(encoding="utf-8"))
    head = object_id(manifest["head"])
    tree = object_id(manifest["tree"])
    if head != expected_head:
        raise ValueError(f"Snapshot HEAD mismatch: {snapshot.name}")
    files = {}
    for name, blob_id in manifest["files"].items():
        if not safe_path(name):
            raise ValueError(f"Unexpected snapshot path: {name}")
        path = snapshot / name
        if not path.resolve().is_relative_to(snapshot.resolve()):
            raise ValueError(f"Snapshot path escapes its folder: {name}")
        data = path.read_bytes()
        actual = hashlib.sha1(f"blob {len(data)}\0".encode() + data).hexdigest()
        if actual != object_id(blob_id):
            raise ValueError(f"Snapshot blob mismatch: {name}")
        files[name] = data
    return head, tree, files


def write_versions(site, sources):
    versions = {}
    for version, (head, tree, files) in sources.items():
        if not {"studio/index.html", "studio/main.mjs", "src/core.mjs"} <= files.keys():
            raise ValueError(f"Incomplete studio files: {version}")
        for name, data in sorted(files.items()):
            destination = site / version / name
            destination.parent.mkdir(parents=True, exist_ok=True)
            destination.write_bytes(data)
        versions[version] = {"head": head, "tree": tree}
    return versions


def write_launchers(package):
    for name, flags in (("LOCAL", "--open"), ("LAN", "--lan")):
        commands = ['@echo off', 'setlocal', 'cd /d "%~dp0"']
        if name == "LAN":
            commands.extend(('ipconfig', 'set "chartLan="', 'set /p "chartLan=Windows Wi-Fi IPv4: "',
                             'if not defined chartLan exit /b 1'))
        commands.extend(('where py >nul 2>nul', 'if errorlevel 1 (',
                         f'  python serve.py {flags}', ') else (',
                         f'  py -3 serve.py {flags}', ')', 'pause', ''))
        (package / f"START-{name}.cmd").write_bytes("\r\n".join(commands).encode("ascii"))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("v4", help="Fixed v4 commit or Git ref")
    parser.add_argument("output", type=Path)
    parser.add_argument("--repository", type=Path, default=HERE.parent.parent)
    parser.add_argument("--snapshot-root", type=Path,
                        help="Alternative to Git: v2, v3, v4 directories with a fixed-tree inventory and raw blobs")
    args = parser.parse_args()
    revisions = {**BASELINES, "v4": args.v4}
    sources = {version: from_snapshot(args.snapshot_root / version, ref) if args.snapshot_root
               else from_git(args.repository, ref) for version, ref in revisions.items()}
    args.output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as tmp:
        package = Path(tmp)
        site = package / "site"
        versions = write_versions(site, sources)
        for name in ("compare-field.html", "compare-field.mjs"):
            shutil.copyfile(HERE / name, site / name)
        shutil.copyfile(HERE / "serve.py", package / "serve.py")
        (package / "READ-ME.md").write_text(MANUAL, encoding="utf-8")
        write_launchers(package)
        manifest = {"version": 2, "profile": "three-version-field-comparison", "entry": "compare-field.html",
                    "versions": versions,
                    "launchFiles": {path.name: checksum(path.read_bytes()) for path in sorted(package.iterdir())
                                    if path.is_file()},
                    "files": {path.relative_to(site).as_posix(): checksum(path.read_bytes())
                              for path in sorted(site.rglob("*")) if path.is_file()}}
        manifest["kitId"] = checksum(json.dumps(manifest, sort_keys=True).encode())
        (site / "build.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
        filename = args.output / f"Chart-V4-Field-Kit-{versions['v4']['head'][:8]}.zip"
        with ZipFile(filename, "x", ZIP_DEFLATED) as archive:
            for path in sorted(package.rglob("*")):
                if path.is_file():
                    entry = ZipInfo(path.relative_to(package).as_posix())
                    entry.external_attr = 0o100644 << 16
                    archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)
    filename.with_suffix(".zip.sha256").write_text(f"{checksum(filename.read_bytes())}  {filename.name}\n")
    print(filename)


if __name__ == "__main__":
    main()
