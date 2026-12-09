"""Serve the verified package over loopback or a selected private LAN address."""
import argparse
import hashlib
import ipaddress
import json
import mimetypes
import os
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

PRIVATE_RANGES = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))


class PackageHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, files, entry, **kwargs):
        self.files = files
        self.entry = entry
        super().__init__(*args, **kwargs)

    def serve_file(self, method):
        path = urlsplit(self.path).path
        if path == "/" and "/" in self.entry:
            self.send_response(307)
            self.send_header("Location", "/" + self.entry)
            self.end_headers()
            return
        if path == "/":
            path = "/" + self.entry
        if path.lstrip("/") not in self.files or not path.startswith("/"):
            self.send_error(404)
            return
        self.path = path
        method()

    def do_GET(self):
        self.serve_file(super().do_GET)

    def do_HEAD(self):
        self.serve_file(super().do_HEAD)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--lan", action="store_true")
    options = parser.parse_args()
    try:
        address = ipaddress.IPv4Address(os.environ.get("chartLan", "") if options.lan else options.bind)
    except ipaddress.AddressValueError as exc:
        parser.error(str(exc))
    if not (address.is_loopback or any(address in network for network in PRIVATE_RANGES)):
        parser.error("Enter the PC's private IPv4 address, or leave the value at 127.0.0.1.")
    root = Path(__file__).resolve().parent / "site"
    manifest = json.loads((root / "build.json").read_text(encoding="utf-8"))
    files = manifest["files"]
    actual = {
        path.relative_to(root).as_posix()
        for path in root.rglob("*") if path.is_file() and path != root / "build.json"
    }
    if actual != set(files) or manifest["entry"] not in files:
        parser.error("Package contents do not match build.json. Extract a fresh copy.")
    for name, expected in files.items():
        path = root / name
        if not path.resolve().is_relative_to(root) or hashlib.sha256(path.read_bytes()).hexdigest() != expected:
            parser.error(f"Package checksum mismatch: {name}")
    mimetypes.add_type("text/javascript", ".mjs")
    factory = partial(PackageHandler, directory=str(root), files={*files, "build.json"}, entry=manifest["entry"])
    with ThreadingHTTPServer((str(address), options.port), factory) as server:
        url = f"http://{address}:{server.server_port}/"
        print(f"{url}\nStop the server with Ctrl+C.", flush=True)
        if options.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
