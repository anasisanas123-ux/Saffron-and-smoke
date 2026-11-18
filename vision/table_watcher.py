"""
Table occupancy watcher.

Reads one or more RTSP / CCTV streams, detects people (and leftover dishes)
with YOLO, decides per table whether it is free / occupied / needs_cleaning,
and pushes changes to the website's /api/tables/occupancy endpoint.

Run on a PC inside the restaurant (same network as the cameras):
    python table_watcher.py --config config.yaml
Add --show to open a preview window with the table zones drawn.
"""

from __future__ import annotations

import argparse
import logging
import os
import threading
import time
from collections import deque
from dataclasses import dataclass, field

import cv2
import numpy as np
import requests
import yaml
from ultralytics import YOLO

log = logging.getLogger("table_watcher")

# COCO class ids used by YOLO models
PERSON = 0
LEFTOVER_CLASSES = {39, 40, 41, 42, 43, 44, 45}  # bottle, wine glass, cup, fork, knife, spoon, bowl


# ----------------------------------------------------------------------------
# Camera reader: keeps only the latest frame so we never process stale video
# ----------------------------------------------------------------------------
class LatestFrameReader:
    def __init__(self, source: str | int, name: str, playback_speed: float = 1.0):
        self.source = source
        self.name = name
        # A video file (for testing) is played at its real speed and looped, like a live camera
        self.is_file = isinstance(source, str) and os.path.isfile(source)
        self.playback_speed = playback_speed
        self.frame: np.ndarray | None = None
        self.frame_time = 0.0
        self.lock = threading.Lock()
        self.stopped = False
        threading.Thread(target=self._run, daemon=True).start()

    def _open(self) -> cv2.VideoCapture:
        cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG) if isinstance(self.source, str) else cv2.VideoCapture(self.source)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        return cap

    def _run(self) -> None:
        cap = self._open()
        frame_delay = 0.0
        if self.is_file:
            fps = cap.get(cv2.CAP_PROP_FPS) or 25
            frame_delay = 1.0 / (fps * self.playback_speed)
        while not self.stopped:
            t0 = time.time()
            ok, frame = cap.read()
            if not ok and self.is_file:
                log.info("[%s] test video finished, looping", self.name)
                cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                continue
            if frame_delay:
                time.sleep(max(0.0, frame_delay - (time.time() - t0)))
            if not ok:
                log.warning("[%s] stream lost, reconnecting in 5s", self.name)
                cap.release()
                time.sleep(5)
                cap = self._open()
                continue
            with self.lock:
                self.frame = frame
                self.frame_time = time.time()
        cap.release()

    def latest(self) -> tuple[np.ndarray | None, float]:
        with self.lock:
            return (None if self.frame is None else self.frame.copy()), self.frame_time


# ----------------------------------------------------------------------------
# Per-table state with smoothing so a person leaning out of frame for a second
# does not flip the table to "free".
# ----------------------------------------------------------------------------
@dataclass
class TableState:
    code: str
    polygon: np.ndarray
    history: deque = field(default_factory=lambda: deque(maxlen=10))
    status: str = "unknown"
    people: int = 0
    last_person_seen: float = 0.0
    last_sent: float = 0.0
    sent_status: str = ""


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


def push_updates(api_url: str, api_key: str, updates: list[dict]) -> bool:
    try:
        r = requests.post(
            api_url,
            json={"updates": updates},
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=10,
        )
        if r.status_code != 200:
            log.error("API error %s: %s", r.status_code, r.text[:200])
            return False
        return True
    except requests.RequestException as e:
        log.error("API unreachable: %s", e)
        return False


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", default="config.yaml")
    ap.add_argument("--show", action="store_true", help="show preview windows")
    ap.add_argument("--record", metavar="FILE.mp4", help="save the annotated view of the first camera to a video file")
    ap.add_argument("--duration", type=float, default=0, help="stop after this many seconds (0 = run forever)")
    args = ap.parse_args()

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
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

    model = YOLO(cfg.get("model", "yolo11n.pt"))  # downloads automatically on first run

    cameras = []
    for cam in cfg["cameras"]:
        source = cam["source"]
        if isinstance(source, str) and source.isdigit():
            source = int(source)  # webcam index
        reader = LatestFrameReader(source, cam["name"], float(cam.get("playback_speed", 1.0)))
        tables = [TableState(code=t["code"], polygon=np.array(t["polygon"], dtype=np.int32)) for t in cam["tables"]]
        cameras.append((cam["name"], reader, tables))
        log.info("Camera %s watching tables %s", cam["name"], [t.code for t in tables])

    api_url = cfg["api_url"].rstrip("/") + "/api/tables/occupancy"
    api_key = cfg["api_key"]
    recorder: cv2.VideoWriter | None = None
    started = time.time()
    last_api = "not sent yet"

    while True:
        loop_start = time.time()
        if args.duration and loop_start - started > args.duration:
            break
        pending: list[dict] = []

        for name, reader, tables in cameras:
            frame, ts = reader.latest()
            if frame is None or time.time() - ts > 15:
                continue  # camera offline / stale; the website marks the table "camera offline" after a while

            result = model.predict(frame, conf=settings["confidence"], verbose=False)[0]
            boxes = result.boxes
            dets = []
            if boxes is not None and len(boxes):
                for (x1, y1, x2, y2), cls in zip(boxes.xyxy.cpu().numpy(), boxes.cls.cpu().numpy().astype(int)):
                    dets.append((int(cls), (x1 + x2) / 2, (y1 + y2) / 2, y2, (x1, y1, x2, y2)))

            for t in tables:
                # A seated person's box center is usually over the chair/table zone
                people = sum(1 for c, cx, cy, by, _ in dets if c == PERSON and point_in_zone(t.polygon, cx, cy))
                leftovers = sum(1 for c, cx, cy, by, _ in dets if c in LEFTOVER_CLASSES and point_in_zone(t.polygon, cx, cy))
                new_status = decide_status(t, people, leftovers, settings)
                if new_status != "occupied":
                    t.people = 0  # a passer-by seen for a moment is not a guest count

                changed = new_status != t.sent_status
                heartbeat_due = time.time() - t.last_sent > settings["heartbeat_seconds"]
                t.status = new_status
                if changed or heartbeat_due:
                    pending.append({"code": t.code, "status": new_status, "people": t.people})

            if args.show or (args.record and name == cameras[0][0]):
                vis = annotate(frame, dets, tables, name, last_api)
                if args.show:
                    cv2.imshow(name, vis)
                if args.record and name == cameras[0][0]:
                    if recorder is None:
                        h, w = vis.shape[:2]
                        rec_fps, rec_start, rec_written = 10.0, time.time(), 0
                        recorder = cv2.VideoWriter(args.record, cv2.VideoWriter_fourcc(*"mp4v"), rec_fps, (w, h))
                    # repeat frames as needed so the recording plays back in real time
                    due = int((time.time() - rec_start) * rec_fps) + 1
                    while rec_written < due:
                        recorder.write(vis)
                        rec_written += 1

        if pending:
            ok = push_updates(api_url, api_key, pending)
            last_api = f"{time.strftime('%H:%M:%S')} sent {len(pending)} update(s) -> {'OK' if ok else 'FAILED'}"
        if pending and ok:
            now = time.time()
            sent = {u["code"]: u["status"] for u in pending}
            for _, _, tables in cameras:
                for t in tables:
                    if t.code in sent:
                        if t.sent_status != sent[t.code]:
                            log.info("%s -> %s", t.code, sent[t.code])
                        t.sent_status = sent[t.code]
                        t.last_sent = now

        if args.show and cv2.waitKey(1) & 0xFF == ord("q"):
            break
        time.sleep(max(0.0, settings["interval_seconds"] - (time.time() - loop_start)))

    if recorder is not None:
        recorder.release()
        log.info("Saved recording to %s", args.record)


STATUS_COLORS = {"free": (60, 190, 60), "occupied": (40, 40, 230), "needs_cleaning": (0, 165, 255)}


def annotate(frame: np.ndarray, dets: list, tables: list[TableState], name: str, last_api: str) -> np.ndarray:
    """Draw detections, table zones and a status panel (used by --show and --record)."""
    vis = frame.copy()
    overlay = vis.copy()
    for t in tables:
        cv2.fillPoly(overlay, [t.polygon], STATUS_COLORS.get(t.status, (160, 160, 160)))
    vis = cv2.addWeighted(overlay, 0.22, vis, 0.78, 0)
    for c, cx, cy, by, (x1, y1, x2, y2) in dets:
        if c == PERSON:
            cv2.rectangle(vis, (int(x1), int(y1)), (int(x2), int(y2)), (0, 220, 255), 2)
            cv2.circle(vis, (int(cx), int(cy)), 4, (0, 220, 255), -1)
        elif c in LEFTOVER_CLASSES:
            cv2.rectangle(vis, (int(x1), int(y1)), (int(x2), int(y2)), (220, 200, 0), 1)
    for t in tables:
        color = STATUS_COLORS.get(t.status, (160, 160, 160))
        cv2.polylines(vis, [t.polygon], True, color, 3)
        x, y = t.polygon[0]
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
