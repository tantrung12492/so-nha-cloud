"""
Lightweight local Facebook Group posting worker for Sổ Nhà.
Runs on your own PC (home IP + real Chrome profile) and pulls pending items
from /api/fb-queue. Temp files are wiped immediately after each post.

Usage:
  pip install playwright
  playwright install chromium
  set SONHA_URL=https://your-app.vercel.app
  set SONHA_EMAIL=you@email.com
  set SONHA_PASSWORD=your-password
  python scripts/fb_worker.py --dry-run   # preview only, do not post
  python scripts/fb_worker.py             # live run with random 3-10 min delays
"""

import argparse
import json
import os
import random
import sys
import tempfile
import time
import urllib.error
import urllib.request

def api_call(base_url: str, path: str, method: str = "GET", data=None, token: str = ""):
    url = base_url.rstrip("/") + path
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    body = json.dumps(data).encode("utf-8") if data is not None else None
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def login(base_url: str, email: str, password: str) -> str:
    res = api_call(base_url, "/api/session", "POST", {"email": email, "password": password})
    token = res.get("access_token", "")
    if not token:
        raise RuntimeError("Không lấy được token đăng nhập Sổ Nhà.")
    return token


POSTED_LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "fb_posted.log")


def load_posted() -> set:
    try:
        with open(POSTED_LOG, encoding="utf-8") as fp:
            return {line.strip() for line in fp if line.strip()}
    except FileNotFoundError:
        return set()


def remember_posted(item_id: str) -> None:
    with open(POSTED_LOG, "a", encoding="utf-8") as fp:
        fp.write(item_id + "\n")


class Session:
    """Giữ token, tự đăng nhập lại khi hết hạn (401)."""

    def __init__(self, base_url: str, email: str, password: str):
        self.base_url, self.email, self.password = base_url, email, password
        self.token = login(base_url, email, password)

    def call(self, path: str, method: str = "GET", data=None):
        try:
            return api_call(self.base_url, path, method, data, self.token)
        except urllib.error.HTTPError as exc:
            if exc.code != 401:
                raise
            self.token = login(self.base_url, self.email, self.password)
            return api_call(self.base_url, path, method, data, self.token)

    def set_status(self, item_id: str, status: str, error: str = "") -> None:
        try:
            self.call(f"/api/fb-queue/{item_id}", "PUT", {"status": status, "error": error})
        except Exception as exc:  # noqa: BLE001
            print(f"  (Chưa cập nhật được trạng thái: {exc})", file=sys.stderr)


def build_image_url_map(session: "Session") -> dict:
    """Fetch signed image URLs from /api/listings into memory (no disk cache)."""
    url_map = {}
    try:
        rows = session.call("/api/listings")
        for row in rows:
            refs = row.get("imageRefs") or []
            urls = row.get("images") or []
            for ref, u in zip(refs, urls):
                if ref and u:
                    url_map[ref] = u
    except Exception as exc:  # noqa: BLE001
        print(f"  (Không lấy được danh sách link ảnh: {exc})", file=sys.stderr)
    return url_map


def download_temp_images(image_refs: list, url_map: dict, tmp_dir: str) -> list:
    """Download images to a temporary directory wiped right after posting."""
    files = []
    for idx, ref in enumerate(image_refs, start=1):
        img_url = url_map.get(ref)
        if not img_url:
            continue
        dest = os.path.join(tmp_dir, f"anh-{idx:02d}.jpg")
        try:
            with urllib.request.urlopen(img_url, timeout=30) as resp, open(dest, "wb") as fp:
                fp.write(resp.read())
            files.append(dest)
        except Exception as exc:  # noqa: BLE001
            print(f"  (Bỏ qua ảnh {idx} do lỗi tải: {exc})", file=sys.stderr)
    return files


def post_to_group(page, group_url: str, text: str, image_files: list, dry_run: bool) -> None:
    print(f"  -> Đang mở nhóm: {group_url}")
    page.goto(group_url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(random.randint(3000, 5000))
    if dry_run:
        print(f"  [DRY-RUN] Nội dung ({len(text)} ký tự), ảnh đính kèm: {len(image_files)}")
        return

    print("  -> Đang mở ô soạn bài...")
    composer = page.locator('[role="button"]:has-text("Bạn viết gì đi"), [role="button"]:has-text("Write something"), [role="button"]:has-text("Tạo bài viết"), [role="button"]:has-text("Create post")')
    composer.first.click(timeout=20000)
    page.wait_for_timeout(random.randint(1800, 3000))

    dialog = page.locator('[role="dialog"]').filter(has=page.locator('[contenteditable="true"]')).last
    textbox = dialog.locator('[contenteditable="true"][role="textbox"], [contenteditable="true"]').first
    textbox.wait_for(state="visible", timeout=15000)
    textbox.click(timeout=10000)
    print("  -> Đang gõ nội dung...")
    for chunk in text.split("\n"):
        page.keyboard.insert_text(chunk)
        page.keyboard.press("Enter")
        page.wait_for_timeout(random.randint(200, 550))

    if image_files:
        print(f"  -> Đang đính kèm {len(image_files)} ảnh...")
        file_input = dialog.locator('input[type="file"][accept*="image"]')
        if file_input.count() == 0:
            # Click Photo/Video button inside dialog to mount file input
            pic_btn = dialog.locator('[aria-label*="Ảnh/video"], [aria-label*="Photo/video"], [aria-label*="Ảnh"]')
            if pic_btn.count() > 0:
                pic_btn.first.click(timeout=10000)
                page.wait_for_timeout(1200)
            file_input = dialog.locator('input[type="file"][accept*="image"]')
        if file_input.count() > 0:
            file_input.first.set_input_files(image_files)
            page.wait_for_timeout(random.randint(3500, 6000))
        else:
            print("  (Không tìm thấy ô chọn ảnh trong hộp thoại FB, sẽ đăng chỉ chữ)", file=sys.stderr)

    print("  -> Đang bấm Đăng...")
    post_btn = dialog.locator('[role="button"][aria-label="Đăng"], [role="button"][aria-label="Post"], [role="button"]:has-text("Đăng"), button:has-text("Đăng"), button:has-text("Post")')
    post_btn.last.click(timeout=15000)
    page.wait_for_timeout(random.randint(4000, 7000))


def main() -> int:
    parser = argparse.ArgumentParser(description="Sổ Nhà Facebook Group Worker")
    parser.add_argument("--dry-run", action="store_true", help="Preview posts without clicking Post")
    args = parser.parse_args()

    base_url = os.environ.get("SONHA_URL", "").strip()
    email = os.environ.get("SONHA_EMAIL", "").strip()
    password = os.environ.get("SONHA_PASSWORD", "").strip()
    profile_dir = os.environ.get("FB_PROFILE_DIR", "").strip()
    min_delay = int(os.environ.get("FB_MIN_DELAY", "180"))
    max_delay = int(os.environ.get("FB_MAX_DELAY", "600"))

    if not base_url or not email or not password:
        print("Thiếu biến môi trường SONHA_URL, SONHA_EMAIL hoặc SONHA_PASSWORD.", file=sys.stderr)
        return 1

    session = Session(base_url, email, password)
    queue = session.call("/api/fb-queue")
    pending = [item for item in queue if item.get("status") == "pending"]
    posted = load_posted()
    if not args.dry_run:
        # Bài đã gửi lên FB nhưng lần trước chưa báo được: chỉ đánh dấu, không đăng lại
        for item in [i for i in pending if i["id"] in posted]:
            session.set_status(item["id"], "done")
    pending = [i for i in pending if i["id"] not in posted]
    if not pending:
        print("Không có bài nào trong hàng đợi.")
        return 0

    url_map = build_image_url_map(session)
    print(f"Tìm thấy {len(pending)} bài chờ đăng (delay random {min_delay}-{max_delay}s).")

    if args.dry_run:
        for idx, item in enumerate(pending, start=1):
            p = item.get("payload", {})
            img_count = len([r for r in (p.get("imageRefs") or []) if r in url_map])
            print(f"[{idx}/{len(pending)}] {p.get('groupName') or p.get('groupUrl')} ({img_count} ảnh)")
            print(p.get("text", ""))
            print("-" * 40)
            if idx < len(pending):
                wait_s = random.randint(min_delay, max_delay)
                print(f"  (Nếu chạy thật sẽ nghỉ {wait_s}s ~ {wait_s/60:.1f} phút trước bài tiếp)\n")
        return 0

    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        print("Chưa cài playwright. Chạy: py -m pip install playwright && py -m playwright install chromium", file=sys.stderr)
        return 1

    with tempfile.TemporaryDirectory(prefix="sonha-fb-") as _tmp, sync_playwright() as pw:
        user_dir = profile_dir or os.path.join(_tmp, "profile")
        try:
            context = pw.chromium.launch_persistent_context(user_dir, headless=False, channel="chrome")
        except Exception:
            context = pw.chromium.launch_persistent_context(user_dir, headless=False)
        page = context.pages[0] if context.pages else context.new_page()
        try:
            for idx, item in enumerate(pending, start=1):
                item_id = item["id"]
                p = item.get("payload", {})
                group_url = p.get("groupUrl", "")
                print(f"[{idx}/{len(pending)}] Đang xử lý: {p.get('groupName') or group_url}")
                posted_ok = False
                try:
                    # Tải ảnh vào thư mục tạm, thoát khối `with` là tự xoá sạch khỏi máy
                    with tempfile.TemporaryDirectory(prefix="sonha-fb-img-") as img_dir:
                        image_files = download_temp_images(p.get("imageRefs") or [], url_map, img_dir)
                        if image_files:
                            print(f"  -> Đã tải {len(image_files)} ảnh tạm (sẽ tự xoá sau khi đăng).")
                        post_to_group(page, group_url, p.get("text", ""), image_files, dry_run=False)
                    posted_ok = True
                    remember_posted(item_id)
                    session.set_status(item_id, "done")
                    print("  -> Thành công (đã xoá ảnh tạm).")
                except Exception as exc:  # noqa: BLE001
                    if not posted_ok:
                        session.set_status(item_id, "failed", str(exc))
                    print(f"  -> Lỗi: {exc}", file=sys.stderr)

                if idx < len(pending):
                    if posted_ok:
                        wait_s = random.randint(min_delay, max_delay)
                        print(f"  Nghỉ {wait_s}s (~{wait_s/60:.1f} phút) cho tự nhiên...")
                        time.sleep(wait_s)
                    else:
                        print("  (Bài vừa rồi lỗi nên chuyển nhanh sau 5s...)")
                        time.sleep(5)
        finally:
            context.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
