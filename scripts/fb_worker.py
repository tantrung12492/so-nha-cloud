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


def post_to_group(page, group_url: str, text: str, dry_run: bool) -> None:
    page.goto(group_url, wait_until="domcontentloaded", timeout=60000)
    page.wait_for_timeout(random.randint(3500, 6000))
    if dry_run:
        print(f"  [DRY-RUN] Đã mở nhóm: {group_url}")
        print(f"  [DRY-RUN] Nội dung ({len(text)} ký tự):\n{text}\n")
        return

    composer = page.get_by_role("button", name="Bạn viết gì đi...")
    if composer.count() == 0:
        composer = page.get_by_text("Write something...", exact=False)
    composer.first.click(timeout=15000)
    page.wait_for_timeout(random.randint(1500, 2800))

    textbox = page.get_by_role("dialog").get_by_role("textbox").first
    textbox.click()
    # Type in small natural chunks instead of instant paste
    for chunk in text.split("\n"):
        page.keyboard.insert_text(chunk)
        page.keyboard.press("Enter")
        page.wait_for_timeout(random.randint(250, 700))

    page.wait_for_timeout(random.randint(1500, 3000))
    post_btn = page.get_by_role("dialog").get_by_role("button", name="Đăng")
    if post_btn.count() == 0:
        post_btn = page.get_by_role("dialog").get_by_role("button", name="Post")
    post_btn.first.click(timeout=15000)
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

    print(f"Tìm thấy {len(pending)} bài chờ đăng (delay random {min_delay}-{max_delay}s).")

    use_random = os.environ.get("FB_RANDOMIZE", "0") == "1"
    if args.dry_run:
        for idx, item in enumerate(pending, start=1):
            p = item.get("payload", {})
            raw_text = p.get("text", "")
            varied = randomize_text(raw_text) if use_random else raw_text
            print(f"[{idx}/{len(pending)}] {p.get('groupName') or p.get('groupUrl')}")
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
                print(f"[{idx}/{len(pending)}] Đang đăng: {p.get('groupName') or group_url}")
                try:
                    post_to_group(page, group_url, varied, dry_run=False)
                    api_call(base_url, f"/api/fb-queue/{item_id}", "PUT", {"status": "done"}, token)
                    print("  -> Thành công.")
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
                    wait_s = random.randint(min_delay, max_delay)
                    print(f"  Nghỉ {wait_s}s (~{wait_s/60:.1f} phút) cho tự nhiên...")
                    time.sleep(wait_s)
        finally:
            context.close()

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
