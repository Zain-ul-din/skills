#!/usr/bin/env python3
"""Frame-by-frame smoothness check for a rendered demo.

  python3 smoothness.py demo.mp4

Prints SPIKES (a frame changing far more than its neighbours: a jump, pop or
snap) and STUTTERS (an identical frame inside motion: a hitch). Page
navigations show up as spikes and are expected; everything else is a lead.
Localise a spike by diffing the two frames around it (pixel bbox of change).
"""
import re, subprocess, sys, tempfile, os

video = sys.argv[1]
fd, log = tempfile.mkstemp(suffix=".txt"); os.close(fd)
subprocess.run(["ffmpeg", "-loglevel", "error", "-i", video, "-vf",
    f"scale=480:-1,tblend=all_mode=difference,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file={log}",
    "-f", "null", "-"], check=True)
v = [float(x) for x in re.findall(r"YAVG=([\d.]+)", open(log).read())]
os.remove(log)
spikes = []
for i in range(2, len(v) - 2):
    nb = (v[i-2] + v[i-1] + v[i+1] + v[i+2]) / 4
    if v[i] > 1.5 and v[i] > 2.2 * nb + 0.3:
        spikes.append((round((i + 1) / 60, 2), round(v[i], 2), round(nb, 2)))
stutters = [round((i + 1) / 60, 2) for i in range(1, len(v) - 1) if v[i] < 0.02 and v[i-1] > 0.4 and v[i+1] > 0.4]
print(f"{len(v)} frames")
print(f"SPIKES ({len(spikes)}): (t_sec, diff, neighbour_avg)", spikes)
print(f"STUTTERS ({len(stutters)}):", stutters)
