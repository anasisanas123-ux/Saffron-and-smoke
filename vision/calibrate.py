"""
Draw table zones on a camera snapshot and print/save them for config.yaml.

    python calibrate.py --source "rtsp://user:pass@192.168.1.64:554/Streaming/Channels/101" --tables T1,T2,T3

Controls:
  left click   add a corner point for the current table
  right click  undo last point
  n / Enter    finish current table, go to next
  s            save zones to zones_<timestamp>.yaml and quit
  q            quit without saving
Draw each zone around the table AND its chairs (where seated people appear).
"""

import argparse
import time

import cv2
import numpy as np
import yaml


def grab_frame(source):
    cap = cv2.VideoCapture(int(source) if str(source).isdigit() else source)
    frame = None
    for _ in range(30):  # skip the first frames, RTSP often starts grey
        ok, f = cap.read()
        if ok:
            frame = f
    cap.release()
    if frame is None:
        raise SystemExit(f"Could not read from {source}")
    return frame


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True, help="RTSP url, video file, or webcam index")
    ap.add_argument("--tables", required=True, help="comma separated table codes, e.g. T1,T2")
    args = ap.parse_args()

    codes = [c.strip() for c in args.tables.split(",") if c.strip()]
    frame = grab_frame(args.source)
    zones = {c: [] for c in codes}
    idx = 0

    def on_mouse(event, x, y, *_):
        if idx >= len(codes):
            return
        if event == cv2.EVENT_LBUTTONDOWN:
            zones[codes[idx]].append([x, y])
        elif event == cv2.EVENT_RBUTTONDOWN and zones[codes[idx]]:
            zones[codes[idx]].pop()

    cv2.namedWindow("calibrate", cv2.WINDOW_NORMAL)
    cv2.setMouseCallback("calibrate", on_mouse)

    while True:
        vis = frame.copy()
        for i, c in enumerate(codes):
            pts = zones[c]
            color = (0, 255, 255) if i == idx else (0, 200, 0)
            for p in pts:
                cv2.circle(vis, tuple(p), 4, color, -1)
            if len(pts) > 1:
                cv2.polylines(vis, [np.array(pts, dtype=np.int32)], i != idx, color, 2)
            if pts:
                cv2.putText(vis, c, tuple(pts[0]), cv2.FONT_HERSHEY_SIMPLEX, 0.8, color, 2)
        msg = f"Drawing {codes[idx]}  (n=next, s=save, q=quit)" if idx < len(codes) else "All done - press s to save"
        cv2.putText(vis, msg, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
        cv2.imshow("calibrate", vis)

        key = cv2.waitKey(30) & 0xFF
        if key in (ord("n"), 13) and idx < len(codes):
            if len(zones[codes[idx]]) < 3:
                print("A zone needs at least 3 points")
            else:
                idx += 1
        elif key == ord("s"):
            out = [{"code": c, "polygon": zones[c]} for c in codes if len(zones[c]) >= 3]
            path = f"zones_{int(time.time())}.yaml"
            with open(path, "w", encoding="utf-8") as f:
                yaml.safe_dump({"tables": out}, f, default_flow_style=None)
            print(f"Saved {path} — paste its 'tables' list under the camera in config.yaml")
            print(yaml.safe_dump({"tables": out}, default_flow_style=None))
            break
        elif key == ord("q"):
            break

    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()
