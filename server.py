"""StsCardTagger 本地服务。"""
from functools import partial
from hashlib import sha256
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from threading import Lock, Timer
from urllib.request import urlopen
from xml.etree.ElementTree import ParseError
from zipfile import BadZipFile, ZipFile, ZIP_DEFLATED
import argparse
import json
import os
import webbrowser

from excel import read_xlsx, write_xlsx

ROOT = Path(__file__).resolve().parent
PUBLIC = ROOT / "public"
LOCK = Lock()
LIMIT = 16 * 1024 * 1024
PRODUCT = b"StsCardTagger/1"


def unique_entries(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"JSON 键重复：{key}")
        result[key] = value
    return result


def decode(raw):
    return json.loads(raw.decode("utf-8-sig"), object_pairs_hook=unique_entries)


def encode(value):
    return json.dumps(value, ensure_ascii=False, indent=2, allow_nan=False).encode()


def read_bundle(raw):
    with ZipFile(BytesIO(raw)) as archive:
        if sum(f.file_size for f in archive.infolist()) > LIMIT:
            raise ValueError("压缩包内容过大")
        return dict(tags=decode(archive.read("tags.json")), links=decode(archive.read("card-tags.json")))


def write_bundle(state):
    buf = BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as archive:
        archive.writestr("tags.json", encode(state["tags"]))
        archive.writestr("card-tags.json", encode(state["links"]))
    return buf.getvalue()


def read_state():
    if not STATE.exists():
        return {"revision": "", "state": None}
    raw = STATE.read_bytes()
    return {"revision": sha256(raw).hexdigest(), "state": decode(raw)}


class App(SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        if args[1].startswith(("4", "5")):
            super().log_message(fmt, *args)

    def end_headers(self):
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'")
        self.send_header("Cache-Control", "public, max-age=86400" if self.path.endswith((".png", ".webp")) else "no-store")
        super().end_headers()

    def reply(self, data, status=200, mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.headers.get("Host") != HOST:
            return self.send_error(403)
        if self.path == "/api/version":
            return self.reply(PRODUCT, mime="text/plain")
        if self.path == "/api/state":
            try:
                with LOCK:
                    return self.reply(encode(read_state()))
            except (ValueError, OSError):
                return self.reply(encode("本地进度无法读取，请检查 data/workspace.json"), 500)
        super().do_GET()

    def save(self, request):
        with LOCK:
            # 另一页已经保存时，保留磁盘上的新版本。
            if request["revision"] != read_state()["revision"]:
                return self.reply(encode("进度已在其他窗口更新，请先导出当前修改，再刷新页面"), 409)
            raw = encode(request["state"])
            STATE.parent.mkdir(parents=True, exist_ok=True)
            temp = STATE.with_suffix(".tmp")
            temp.write_bytes(raw)
            os.replace(temp, STATE)
            self.reply(encode({"revision": sha256(raw).hexdigest()}))

    def do_POST(self):
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != "http://" + HOST:
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= LIMIT:
                raise ValueError("文件为空或超出 16 MB")
            raw = self.rfile.read(size)
            if self.path == "/api/state":
                return self.save(decode(raw))
            if self.path == "/api/xlsx":
                return self.reply(encode(read_xlsx(raw)))
            if self.path == "/api/zip":
                return self.reply(encode(read_bundle(raw)))
            if self.path == "/api/json":
                return self.reply(encode(decode(raw)))
            if self.path == "/api/export/xlsx":
                return self.reply(write_xlsx(decode(raw)), mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
            if self.path == "/api/export/zip":
                return self.reply(write_bundle(decode(raw)), mime="application/zip")
            self.send_error(404)
        except (BadZipFile, ParseError, KeyError, IndexError, TypeError, AttributeError, RuntimeError):
            self.reply(encode("文件结构不完整，请检查文件格式和内容"), 400)
        except ValueError as error:
            self.reply(encode(str(error)), 400)
        except OSError:
            self.reply(encode("无法读写本地文件，请检查目录权限或磁盘空间"), 500)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=17861)
    parser.add_argument("--data", type=Path, default=ROOT / "data")
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    STATE = args.data / "workspace.json"
    HOST = f"127.0.0.1:{args.port}"
    url = f"http://{HOST}/"
    if not (PUBLIC / "library/cards.json").is_file():
        raise SystemExit("缺少卡库，请先运行 prepare.cmd。")
    try:
        server = ThreadingHTTPServer(("127.0.0.1", args.port), partial(App, directory=str(PUBLIC)))
    except OSError:
        with urlopen(url + "api/version", timeout=2) as response:
            if response.read(64) != PRODUCT:
                raise SystemExit("本地端口已被占用。")
        if not args.no_browser:
            webbrowser.open(url)
        raise SystemExit(0)
    print(f"StsCardTagger   {url}\n关闭此窗口即可停止本地服务。", flush=True)
    if not args.no_browser:
        Timer(0.25, webbrowser.open, args=(url,)).start()
    with server:
        server.serve_forever()
