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
    def __init__(self, source: str | int, name: str):
        self.source = source
        self.name = name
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
        while not self.stopped:
            ok, frame = cap.read()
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
        reader = LatestFrameReader(source, cam["name"])
        tables = [TableState(code=t["code"], polygon=np.array(t["polygon"], dtype=np.int32)) for t in cam["tables"]]
        cameras.append((cam["name"], reader, tables))
        log.info("Camera %s watching tables %s", cam["name"], [t.code for t in tables])

    api_url = cfg["api_url"].rstrip("/") + "/api/tables/occupancy"
    api_key = cfg["api_key"]

    while True:
        loop_start = time.time()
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

                changed = new_status != t.sent_status
                heartbeat_due = time.time() - t.last_sent > settings["heartbeat_seconds"]
                t.status = new_status
                if changed or heartbeat_due:
                    pending.append({"code": t.code, "status": new_status, "people": t.people})

            if args.show:
                vis = frame.copy()
                for c, cx, cy, by, (x1, y1, x2, y2) in dets:
                    color = (0, 200, 255) if c == PERSON else (200, 200, 0)
                    cv2.rectangle(vis, (int(x1), int(y1)), (int(x2), int(y2)), color, 2)
                for t in tables:
                    color = {"free": (0, 200, 0), "occupied": (0, 0, 255), "needs_cleaning": (0, 165, 255)}.get(t.status, (180, 180, 180))
                    cv2.polylines(vis, [t.polygon], True, color, 3)
                    x, y = t.polygon[0]
                    cv2.putText(vis, f"{t.code}: {t.status} ({t.people})", (int(x), int(y) - 8),
                                cv2.FONT_HERSHEY_SIMPLEX, 0.7, color, 2)
                cv2.imshow(name, vis)

        if pending and push_updates(api_url, api_key, pending):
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


if __name__ == "__main__":
    main()
