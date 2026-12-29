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

OPENERS = [
    "",
    "Gửi anh/chị tham khảo căn này ạ:\n",
    "Cập nhật giỏ hàng mới bên em:\n",
    "Có căn đang sẵn giao dịch, chia sẻ cả nhà:\n",
    "Anh/chị quan tâm xem nhanh thông tin nhé:\n",
]

CLOSERS = [
    "",
    "\nAnh/chị cần xem nhà thực tế nhắn em nhé.",
    "\nInbox hoặc gọi em để nhận thêm hình chi tiết ạ.",
    "\nHỗ trợ xem nhà linh hoạt, cảm ơn cả nhà đã xem tin.",
    "\nChi tiết pháp lý & giá tốt anh/chị liên hệ trực tiếp em nha.",
]


def randomize_text(raw: str) -> str:
    """Add subtle, natural variation without altering core property facts."""
    body = raw.strip()
    for op in OPENERS:
        t = op.strip()
        if t and body.startswith(t):
            body = body[len(t):].strip()
            break
    for cl in CLOSERS:
        t = cl.strip()
        if t and body.endswith(t):
            body = body[:-len(t)].strip()
            break
    opener = random.choice(OPENERS)
    closer = random.choice(CLOSERS)
    bullet = random.choice(["• ", "- ", "▪ "])
    lines = []
    for line in body.splitlines():
        for old_b in ("• ", "- ", "▪ "):
            if line.startswith(old_b):
                line = bullet + line[len(old_b):]
                break
        lines.append(line)
    body = "\n".join(lines)
    return f"{opener}{body}{closer}".strip()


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


def build_image_url_map(base_url: str, token: str) -> dict:
    """Fetch signed image URLs from /api/listings into memory (no disk cache)."""
    url_map = {}
    try:
        rows = api_call(base_url, "/api/listings", token=token)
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

    token = login(base_url, email, password)
    queue = api_call(base_url, "/api/fb-queue", token=token)
    pending = [item for item in queue if item.get("status") == "pending"]
    if not pending:
        print("Không có bài nào trong hàng đợi.")
        return 0

    url_map = build_image_url_map(base_url, token)
    print(f"Tìm thấy {len(pending)} bài chờ đăng (delay random {min_delay}-{max_delay}s).")

    use_random = os.environ.get("FB_RANDOMIZE", "0") == "1"
    if args.dry_run:
        for idx, item in enumerate(pending, start=1):
            p = item.get("payload", {})
            raw_text = p.get("text", "")
            varied = randomize_text(raw_text) if use_random else raw_text
            img_count = len([r for r in (p.get("imageRefs") or []) if r in url_map])
            print(f"[{idx}/{len(pending)}] {p.get('groupName') or p.get('groupUrl')} ({img_count} ảnh)")
            print(varied)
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
                raw_text = p.get("text", "")
                varied = randomize_text(raw_text) if use_random else raw_text
                print(f"[{idx}/{len(pending)}] Đang xử lý: {p.get('groupName') or group_url}")
                posted_ok = False
                try:
                    # Tải ảnh vào thư mục tạm, thoát khối `with` là tự xoá sạch khỏi máy
                    with tempfile.TemporaryDirectory(prefix="sonha-fb-img-") as img_dir:
                        image_files = download_temp_images(p.get("imageRefs") or [], url_map, img_dir)
                        if image_files:
                            print(f"  -> Đã tải {len(image_files)} ảnh tạm (sẽ tự xoá sau khi đăng).")
                        post_to_group(page, group_url, varied, image_files, dry_run=False)
                    api_call(base_url, f"/api/fb-queue/{item_id}", "PUT", {"status": "done"}, token)
                    posted_ok = True
                    print("  -> Thành công (đã xoá ảnh tạm).")
                except Exception as exc:  # noqa: BLE001
                    api_call(
                        base_url,
                        f"/api/fb-queue/{item_id}",
                        "PUT",
                        {"status": "failed", "error": str(exc)},
                        token,
                    )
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
