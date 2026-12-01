#!/usr/bin/env python3
"""A small Supply Line bot in Python, as a starting point for your own.

It drives the real game simulation through tools/sim-cli.js (needs Node 18+), plays one run with a simple
strategy, and saves the replay. Open the replay in the game with My runs > Open a replay file to watch it.

    python3 tools/bot_example.py                 # random map
    python3 tools/bot_example.py --seed 123 --fac storm
    python3 tools/bot_example.py --daily 2026-11-30
"""
import argparse, json, pathlib, subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
ATTACK = ["autogun", "flame", "arc", "acid", "mortar"]


class Game:
    """One running simulation. Every method sends one JSON command and returns the JSON reply."""

    def __init__(self):
        self.proc = subprocess.Popen(["node", str(ROOT / "tools" / "sim-cli.js")],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)

    def cmd(self, **command):
        self.proc.stdin.write(json.dumps(command) + "\n")
        self.proc.stdin.flush()
        reply = json.loads(self.proc.stdout.readline())
        if not reply.get("ok"):
            raise RuntimeError(reply.get("error"))
        return reply

    def close(self):
        try:
            self.cmd(cmd="quit")
        except Exception:
            pass
        self.proc.wait(timeout=5)


def build_spots(state):
    """Free tiles within reach of the depot, closest to the enemy path first."""
    path = [tuple(p) for p in state["path"]]
    taken = {tuple(d) for d in state["depots"]} | {(t["x"], t["y"]) for t in state["towers"]} | {(r["x"], r["y"]) for r in state["relays"]}
    dx, dy = state["depots"][0]
    spots = []
    for y in range(state["h"]):
        for x in range(state["w"]):
            if (x, y) in taken or (x, y) in path or (x - dx) ** 2 + (y - dy) ** 2 > 13:
                continue
            near = min((x - px) ** 2 + (y - py) ** 2 for px, py in path)
            spots.append((near, x, y))
    return [(x, y) for _, x, y in sorted(spots)]


def play(game, start):
    state = start["state"]
    costs = {k: v["cost"] for k, v in game.cmd(cmd="tables")["towers"].items()}
    while True:
        b = game.cmd(cmd="step", actions=[])["state"]
        if b["phase"] == "over":
            return b
        if b["offer"]:  # take a new attack tower if offered, otherwise the first perk
            pick = next((o for o in b["offer"] if o.startswith("bp:") and o[3:] in ATTACK), b["offer"][0])
            game.cmd(cmd="step", actions=[{"t": "perk", "k": pick}])
            continue
        if b["event"]:  # play it safe
            game.cmd(cmd="step", actions=[{"t": "event", "c": "no"}])
            continue
        if b["phase"] == "build":
            state = game.cmd(cmd="observe")["state"]
            # build: rotate through unlocked attack towers, favouring damage types the enemy resists least
            mine = [k for k in state["avail"] if k in ATTACK]
            mine.sort(key=lambda k: state["res"][{"autogun": "kinetic", "mortar": "kinetic", "flame": "fire", "arc": "shock", "acid": "acid"}[k]])
            cash, actions = state["cash"], []
            for (x, y), kind in zip(build_spots(state), mine * 10):
                if cash < costs[kind] * 1.3:  # leave room for faction price differences
                    break
                actions.append({"t": "place", "x": x, "y": y, "tower": kind})
                cash -= costs[kind] * 1.3
            game.cmd(cmd="step", actions=actions + [{"t": "startWave"}])
            game.cmd(cmd="until", phase="build")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--seed", type=int, default=None)
    ap.add_argument("--fac", default="standard")
    ap.add_argument("--daily", default=None, help="play the daily map for this date, YYYY-MM-DD")
    ap.add_argument("--out", default="supplyline-bot-replay.json")
    a = ap.parse_args()
    game = Game()
    try:
        if a.daily:
            start = game.cmd(cmd="daily", day=a.daily, fac=a.fac)
        else:
            import random
            start = game.cmd(cmd="new", seed=a.seed if a.seed is not None else random.randrange(2**32), fac=a.fac)
        print("Playing", start["code"], "as", a.fac, "on sim version", start["version"])
        end = play(game, start)
        replay = game.cmd(cmd="replay")["replay"]
        check = game.cmd(cmd="check", replay=replay)["result"]
        pathlib.Path(a.out).write_text(json.dumps(replay))
        print(f"Reached wave {end['wave']}. Replay check: {'ok' if check['ok'] and check['wave'] == end['wave'] else check}. Saved {a.out}")
    finally:
        game.close()


if __name__ == "__main__":
    main()
