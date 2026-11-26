"""
Table occupancy watcher (the "camera PC" service).

Reads CCTV / RTSP streams, detects people (and leftover dishes) with YOLO,
decides per table whether it is free / occupied / needs_cleaning, and sends
only that status to the website. Video never leaves the restaurant.

Two ways to configure it:

1. Dashboard mode (normal): config.yaml contains only api_url + api_key.
   Cameras, table zones and settings are managed on the website in
   Staff -> Cameras; this service downloads them every ~20 s, reports whether
   each camera works, and uploads a still picture when an admin asks for one
   (to draw the table zones on).

2. Local mode (testing): config.yaml also has a `cameras:` list with
   pixel polygons (see config.example.yaml / demo).

Run:
    python table_watcher.py --config config.yaml
    --show         preview windows with zones drawn
    --record F.mp4 save the annotated view of the first camera
"""

from __future__ import annotations

import argparse
import hashlib
import json
import logging
import os
import platform
import threading
import time
from collections import deque
from dataclasses import dataclass, field
from logging.handlers import RotatingFileHandler

import cv2
import numpy as np
import requests
import yaml
from ultralytics import YOLO

VERSION = "2.0"
HERE = os.path.dirname(os.path.abspath(__file__))
log = logging.getLogger("table_watcher")

# COCO class ids used by YOLO models
PERSON = 0
LEFTOVER_CLASSES = {39, 40, 41, 42, 43, 44, 45}  # bottle, wine glass, cup, fork, knife, spoon, bowl

CONFIG_REFRESH_SECONDS = 20
STATUS_REPORT_SECONDS = 15
FRAME_STALE_SECONDS = 15


# ----------------------------------------------------------------------------
# Camera reader: keeps only the latest frame so we never process stale video
# ----------------------------------------------------------------------------
def resolve_source(source: str | int) -> str | int:
    if isinstance(source, int):
        return source
    s = str(source).strip()
    if s.isdigit():
        return int(s)  # webcam index
    if "://" not in s and not os.path.isabs(s) and os.path.isfile(os.path.join(HERE, s)):
        return os.path.join(HERE, s)  # video file relative to this folder
    return s


class LatestFrameReader:
    def __init__(self, source: str | int, name: str, playback_speed: float = 1.0):
        self.source = resolve_source(source)
        self.name = name
        # A video file (for testing) is played at its real speed and looped, like a live camera
        self.is_file = isinstance(self.source, str) and os.path.isfile(self.source)
        self.playback_speed = playback_speed
        self.frame: np.ndarray | None = None
        self.frame_time = 0.0
        self.last_error = "connecting..."
        self.lock = threading.Lock()
        self.stopped = False
        threading.Thread(target=self._run, daemon=True).start()

    def _open(self) -> cv2.VideoCapture:
        if isinstance(self.source, str):
            os.environ.setdefault("OPENCV_FFMPEG_CAPTURE_OPTIONS", "rtsp_transport;tcp")  # TCP is more reliable on Wi-Fi/busy networks
            cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
        else:
            cap = cv2.VideoCapture(self.source)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return cap

    def _run(self) -> None:
        retry = 5
        while not self.stopped:
            cap = self._open()
            if not cap.isOpened():
                self.last_error = (
                    "Video file not found on the camera PC" if not self.is_file and isinstance(self.source, str) and "://" not in self.source
                    else "Cannot connect to the camera stream - check IP address, port, username/password and that the PC is on the same network"
                )
                log.warning("[%s] %s (retrying in %ss)", self.name, self.last_error, retry)
                cap.release()
                self._sleep(retry)
                retry = min(retry * 2, 60)
                continue

            frame_delay = 1.0 / ((cap.get(cv2.CAP_PROP_FPS) or 25) * self.playback_speed) if self.is_file else 0.0
            while not self.stopped:
                t0 = time.time()
                ok, frame = cap.read()
                if not ok and self.is_file:
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)  # loop the test video
                    continue
                if not ok:
                    self.last_error = "Stream stopped sending video (camera rebooted or network dropped)"
                    log.warning("[%s] %s, reconnecting", self.name, self.last_error)
                    break
                with self.lock:
                    self.frame = frame
                    self.frame_time = time.time()
                self.last_error = ""
                retry = 5
                if frame_delay:
                    time.sleep(max(0.0, frame_delay - (time.time() - t0)))
            cap.release()
            self._sleep(2)

    def _sleep(self, seconds: float) -> None:
        end = time.time() + seconds
        while not self.stopped and time.time() < end:
            time.sleep(0.2)

    def latest(self) -> tuple[np.ndarray | None, float]:
        with self.lock:
            return (None if self.frame is None else self.frame.copy()), self.frame_time

    def stop(self) -> None:
        self.stopped = True


# ----------------------------------------------------------------------------
# Per-table state with smoothing so a person leaning out of frame for a second
# does not flip the table to "free".
# ----------------------------------------------------------------------------
@dataclass
class TableState:
    code: str
    points: list            # [[x, y], ...] pixels (normalized=False) or 0..1 fractions (normalized=True)
    normalized: bool = False
    history: deque = field(default_factory=lambda: deque(maxlen=10))
    status: str = "unknown"
    people: int = 0
    last_person_seen: float = 0.0
    last_sent: float = 0.0
    sent_status: str = ""
    _poly: np.ndarray | None = None
    _size: tuple[int, int] = (0, 0)

    def polygon(self, w: int, h: int) -> np.ndarray:
        if self._poly is None or self._size != (w, h):
            pts = [[x * w, y * h] for x, y in self.points] if self.normalized else self.points
            self._poly = np.array(pts, dtype=np.int32)
            self._size = (w, h)
        return self._poly


@dataclass
class CameraRuntime:
    id: str
    name: str
    source: str
    reader: LatestFrameReader
    tables: list[TableState]
    snapshot_wanted: bool = False
    size: tuple[int, int] = (0, 0)


def point_in_zone(polygon: np.ndarray, x: float, y: float) -> bool:
    return cv2.pointPolygonTest(polygon, (float(x), float(y)), False) >= 0


def decide_status(t: TableState, people_now: int, leftovers_now: int, cfg: dict) -> str:
    now = time.time()
    t.history.append(people_now)
    if people_now > 0:
        t.last_person_seen = now

    occupied_votes = sum(1 for p in t.history if p > 0)
    t.people = max(t.history) if t.history else 0

    # Occupied if a person appeared in most of the recent frames
    if occupied_votes >= cfg["occupied_min_frames"]:
        return "occupied"
    # Keep "occupied" until nobody has been seen for `free_after_seconds`
    if t.status == "occupied" and now - t.last_person_seen < cfg["free_after_seconds"]:
        return "occupied"
    # Nobody here, but plates/cups left on the table
    if leftovers_now > 0 and cfg.get("detect_leftovers", True):
        return "needs_cleaning"
    return "free"


# ----------------------------------------------------------------------------
# Website API
# ----------------------------------------------------------------------------
class Api:
    def __init__(self, base_url: str, key: str, agent_info: str):
        self.base = base_url.rstrip("/")
        self.s = requests.Session()
        self.s.headers.update({"Authorization": f"Bearer {key}", "X-Agent-Info": agent_info})

    def _call(self, method: str, path: str, **kw) -> requests.Response | None:
        try:
            r = self.s.request(method, self.base + path, timeout=15, **kw)
            if r.status_code == 401:
                log.error("Website rejected the API key (401). api_key in config.yaml must equal VISION_API_KEY on Vercel.")
            elif r.status_code >= 400:
                log.error("Website error %s on %s: %s", r.status_code, path, r.text[:200])
            return r if r.status_code < 400 else None
        except requests.RequestException as e:
            log.error("Website unreachable (%s): %s", path, e)
            return None

    def get_config(self) -> dict | None:
        r = self._call("GET", "/api/vision/config")
        return r.json() if r is not None else None

    def post_status(self, cameras: list[dict]) -> None:
        self._call("POST", "/api/vision/status", json={"cameras": cameras})

    def post_snapshot(self, camera_id: str, jpeg: bytes) -> bool:
        r = self._call("POST", f"/api/vision/snapshot?camera={camera_id}", data=jpeg, headers={"Content-Type": "image/jpeg"})
        return r is not None

    def post_occupancy(self, updates: list[dict]) -> bool:
        return self._call("POST", "/api/tables/occupancy", json={"updates": updates}) is not None


def agent_info() -> str:
    try:
        import torch

        device = torch.cuda.get_device_name(0) if torch.cuda.is_available() else "CPU"
    except Exception:
        device = "CPU"
    return f"{platform.node()} · {device} · v{VERSION}"


def encode_snapshot(frame: np.ndarray) -> bytes:
    h, w = frame.shape[:2]
    if w > 1280:
        frame = cv2.resize(frame, (1280, int(h * 1280 / w)))
    ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 80])
    return buf.tobytes() if ok else b""


# ----------------------------------------------------------------------------
# Camera set management (rebuilt whenever the dashboard config changes)
# ----------------------------------------------------------------------------
def sync_cameras(current: dict[str, CameraRuntime], defs: list[dict], normalized: bool) -> dict[str, CameraRuntime]:
    out: dict[str, CameraRuntime] = {}
    for d in defs:
        cid = str(d.get("id") or d["name"])
        old = current.get(cid)
        if old and old.source == str(d["source"]):
            cam = old
            cam.name = d["name"]
        else:
            if old:
                old.reader.stop()
            reader = LatestFrameReader(d["source"], d["name"], float(d.get("playback_speed", 1.0)))
            cam = CameraRuntime(cid, d["name"], str(d["source"]), reader, [])
            log.info("Camera %s: connecting to %s", d["name"], mask(str(d["source"])))

        zones = d.get("zones") if "zones" in d else d.get("tables", [])
        prev = {t.code: t for t in cam.tables}
        tables = []
        for z in zones:
            t = prev.get(z["code"])
            if t and t.points == z["polygon"]:
                tables.append(t)  # keep its history so status doesn't reset
            else:
                tables.append(TableState(code=z["code"], points=z["polygon"], normalized=normalized))
        if [t.code for t in tables] != [t.code for t in cam.tables]:
            log.info("Camera %s watching tables %s", cam.name, [t.code for t in tables] or "none (draw zones in Staff -> Cameras)")
        cam.tables = tables
        if d.get("snapshot_wanted"):
            cam.snapshot_wanted = True
        out[cid] = cam
    for cid, old in current.items():
        if cid not in out:
            log.info("Camera %s removed", old.name)
            old.reader.stop()
    return out


def mask(source: str) -> str:
    import re

    return re.sub(r"^(\w+://[^:/@]+:)([^@]+)@", r"\1****@", source)


CACHE_FILE = os.path.join(HERE, ".dashboard_config_cache.json")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default=os.path.join(HERE, "config.yaml"))
    ap.add_argument("--show", action="store_true", help="show preview windows")
    ap.add_argument("--record", metavar="FILE.mp4", help="save the annotated view of the first camera to a video file")
    ap.add_argument("--duration", type=float, default=0, help="stop after this many seconds (0 = run forever)")
    ap.add_argument("--log-file", help="also write the log to this file (rotated)")
    args = ap.parse_args()

    handlers: list[logging.Handler] = [logging.StreamHandler()]
    if args.log_file:
        handlers.append(RotatingFileHandler(args.log_file, maxBytes=2_000_000, backupCount=3, encoding="utf-8"))
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s", handlers=handlers)

    with open(args.config, encoding="utf-8") as f:
        cfg = yaml.safe_load(f)

    settings = {
        "occupied_min_frames": 4,     # of the last 10 frames
        "free_after_seconds": 90,     # nobody seen for this long -> no longer occupied
        "heartbeat_seconds": 30,
        "interval_seconds": 1.0,
        "confidence": 0.35,
        "detect_leftovers": True,
        **(cfg.get("settings") or {}),
    }

    dashboard_mode = not cfg.get("cameras")
    api = Api(cfg["api_url"], cfg["api_key"], agent_info())
    log.info("Table watcher v%s, %s mode, website %s", VERSION, "dashboard" if dashboard_mode else "local config", api.base)
    model = YOLO(cfg.get("model", "yolo11n.pt"))  # downloads automatically on first run

    cameras: dict[str, CameraRuntime] = {}
    config_hash = ""
    next_config = 0.0
    next_status = 0.0
    if not dashboard_mode:
        cameras = sync_cameras({}, cfg["cameras"], normalized=False)

    recorder: cv2.VideoWriter | None = None
    rec_fps, rec_start, rec_written = 10.0, 0.0, 0
    started = time.time()
    last_api = "not sent yet"

    while True:
        loop_start = time.time()
        if args.duration and loop_start - started > args.duration:
            break

        # ---- 1. pull cameras/zones/settings from the dashboard ----
        if dashboard_mode and loop_start >= next_config:
            next_config = loop_start + CONFIG_REFRESH_SECONDS
            remote = api.get_config()
            if remote is None and not cameras and os.path.exists(CACHE_FILE):
                log.warning("Website unreachable - using the last saved camera setup")
                with open(CACHE_FILE, encoding="utf-8") as f:
                    remote = json.load(f)
            if remote is not None:
                stable = {**remote, "cameras": [{k: v for k, v in c.items() if k != "snapshot_wanted"} for c in remote.get("cameras", [])]}
                h = hashlib.sha1(json.dumps(stable, sort_keys=True).encode()).hexdigest()
                if h != config_hash:
                    config_hash = h
                    settings.update({k: v for k, v in (remote.get("settings") or {}).items() if v is not None})
                    try:
                        with open(CACHE_FILE, "w", encoding="utf-8") as f:
                            json.dump(stable, f)
                    except OSError:
                        pass
                    if not remote.get("cameras"):
                        log.info("No cameras configured yet - add them in Staff -> Cameras on the website")
                cameras = sync_cameras(cameras, remote.get("cameras", []), normalized=True)

        pending: list[dict] = []
        for cam in cameras.values():
            frame, ts = cam.reader.latest()
            if frame is None or time.time() - ts > FRAME_STALE_SECONDS:
                continue  # camera offline / stale; reported below, website shows it as offline
            h, w = frame.shape[:2]
            cam.size = (w, h)

            # ---- 2. snapshot for drawing zones (only when an admin asks) ----
            if dashboard_mode and cam.snapshot_wanted:
                if api.post_snapshot(cam.id, encode_snapshot(frame)):
                    log.info("Camera %s: sent a picture to the dashboard", cam.name)
                    cam.snapshot_wanted = False
                    next_status = 0  # report the frame size right away

            if not cam.tables:
                continue

            # ---- 3. detect people and decide table status ----
            result = model.predict(frame, conf=settings["confidence"], verbose=False)[0]
            boxes = result.boxes
            dets = []
            if boxes is not None and len(boxes):
                for (x1, y1, x2, y2), cls in zip(boxes.xyxy.cpu().numpy(), boxes.cls.cpu().numpy().astype(int)):
                    dets.append((int(cls), (x1 + x2) / 2, (y1 + y2) / 2, y2, (x1, y1, x2, y2)))

            for t in cam.tables:
                poly = t.polygon(w, h)
                # A seated person's box center is usually over the chair/table zone
                people = sum(1 for c, cx, cy, by, _ in dets if c == PERSON and point_in_zone(poly, cx, cy))
                leftovers = sum(1 for c, cx, cy, by, _ in dets if c in LEFTOVER_CLASSES and point_in_zone(poly, cx, cy))
                new_status = decide_status(t, people, leftovers, settings)
                if new_status != "occupied":
                    t.people = 0  # a passer-by seen for a moment is not a guest count

                changed = new_status != t.sent_status
                heartbeat_due = time.time() - t.last_sent > settings["heartbeat_seconds"]
                t.status = new_status
                if changed or heartbeat_due:
                    pending.append({"code": t.code, "status": new_status, "people": t.people})

            first = next(iter(cameras.values()))
            if args.show or (args.record and cam is first):
                vis = annotate(frame, dets, cam.tables, cam.name, last_api)
                if args.show:
                    cv2.imshow(cam.name, vis)
                if args.record and cam is first:
                    if recorder is None:
                        rec_start = time.time()
                        recorder = cv2.VideoWriter(args.record, cv2.VideoWriter_fourcc(*"mp4v"), rec_fps, (w, h))
                    # repeat frames as needed so the recording plays back in real time
                    due = int((time.time() - rec_start) * rec_fps) + 1
                    while rec_written < due:
                        recorder.write(vis)
                        rec_written += 1

        # ---- 4. send table changes ----
        if pending:
            ok = api.post_occupancy(pending)
            last_api = f"{time.strftime('%H:%M:%S')} sent {len(pending)} update(s) -> {'OK' if ok else 'FAILED'}"
            if ok:
                now = time.time()
                sent = {u["code"]: u["status"] for u in pending}
                for cam in cameras.values():
                    for t in cam.tables:
                        if t.code in sent:
                            if t.sent_status != sent[t.code]:
                                log.info("%s -> %s", t.code, sent[t.code])
                            t.sent_status = sent[t.code]
                            t.last_sent = now

        # ---- 5. tell the dashboard which cameras work ----
        if dashboard_mode and time.time() >= next_status and cameras:
            next_status = time.time() + STATUS_REPORT_SECONDS
            report = []
            for cam in cameras.values():
                _, ts = cam.reader.latest()
                online = ts > 0 and time.time() - ts < FRAME_STALE_SECONDS
                item = {"id": cam.id, "online": online, "message": "" if online else (cam.reader.last_error or "No video")[:300]}
                if cam.size[0]:
                    item.update({"width": cam.size[0], "height": cam.size[1]})
                report.append(item)
            api.post_status(report)

        if args.show and cv2.waitKey(1) & 0xFF == ord("q"):
            break
        time.sleep(max(0.0, settings["interval_seconds"] - (time.time() - loop_start)))

    for cam in cameras.values():
        cam.reader.stop()
    if recorder is not None:
        recorder.release()
        log.info("Saved recording to %s", args.record)


STATUS_COLORS = {"free": (60, 190, 60), "occupied": (40, 40, 230), "needs_cleaning": (0, 165, 255)}


def annotate(frame: np.ndarray, dets: list, tables: list[TableState], name: str, last_api: str) -> np.ndarray:
    """Draw detections, table zones and a status panel (used by --show and --record)."""
    h, w = frame.shape[:2]
    vis = frame.copy()
    overlay = vis.copy()
    for t in tables:
        cv2.fillPoly(overlay, [t.polygon(w, h)], STATUS_COLORS.get(t.status, (160, 160, 160)))
    vis = cv2.addWeighted(overlay, 0.22, vis, 0.78, 0)
    for c, cx, cy, by, (x1, y1, x2, y2) in dets:
        if c == PERSON:
            cv2.rectangle(vis, (int(x1), int(y1)), (int(x2), int(y2)), (0, 220, 255), 2)
            cv2.circle(vis, (int(cx), int(cy)), 4, (0, 220, 255), -1)
        elif c in LEFTOVER_CLASSES:
            cv2.rectangle(vis, (int(x1), int(y1)), (int(x2), int(y2)), (220, 200, 0), 1)
    for t in tables:
        color = STATUS_COLORS.get(t.status, (160, 160, 160))
        poly = t.polygon(w, h)
        cv2.polylines(vis, [poly], True, color, 3)
        x, y = poly[0]
        cv2.putText(vis, t.code, (int(x) + 6, int(y) + 26), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 4)
        cv2.putText(vis, t.code, (int(x) + 6, int(y) + 26), cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)

    # status panel, top-left
    rows = [f"{t.code}: {t.status.replace('_', ' ').upper()}  ({t.people} people)" for t in tables]
    panel_h = 40 + 28 * len(rows) + 30
    cv2.rectangle(vis, (10, 10), (440, 10 + panel_h), (25, 25, 25), -1)
    cv2.putText(vis, f"Camera: {name}   {time.strftime('%H:%M:%S')}", (22, 38), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)
    for i, (t, row) in enumerate(zip(tables, rows)):
        cv2.putText(vis, row, (22, 70 + 28 * i), cv2.FONT_HERSHEY_SIMPLEX, 0.65, STATUS_COLORS.get(t.status, (200, 200, 200)), 2)
    cv2.putText(vis, f"Website: {last_api}", (22, 70 + 28 * len(rows) + 4), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (200, 200, 200), 1)
    return vis


if __name__ == "__main__":
    main()
