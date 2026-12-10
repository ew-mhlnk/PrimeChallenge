"""Имитация наплыва на шлеме: N одновременных пользователей открывают список, турнир и лидерборды.

Только локально, не на проде. База: psql -f seed.sql (6000 юзеров, турнир 500 на 128 с прогнозами у 5000),
API с TELEGRAM_BOT_TOKEN=123456:TEST. Запуск: python rush.py http://localhost:8000 <одновременных> <секунд>
Нужен aiohttp (pip install aiohttp).
"""
import asyncio, hashlib, hmac, json, random, sys, time, urllib.parse
import aiohttp

BASE = sys.argv[1]; CONC = int(sys.argv[2]); DUR = float(sys.argv[3]); TID = 500
TOKEN = "123456:TEST"
secret = hmac.new(b"WebAppData", TOKEN.encode(), hashlib.sha256).digest()

_cache = {}
def init_data(uid):
    if uid in _cache: return _cache[uid]
    _cache[uid] = _make(uid); return _cache[uid]

def _make(uid):
    fields = {"auth_date": str(int(time.time())), "query_id": "AAA",
              "user": json.dumps({"id": uid, "first_name": "U", "username": f"user{uid}"}, separators=(",", ":"))}
    dcs = "\n".join(f"{k}={v}" for k, v in sorted(fields.items()))
    fields["hash"] = hmac.new(secret, dcs.encode(), hashlib.sha256).hexdigest()
    return urllib.parse.urlencode(fields)

lat = {}; errs = {}
async def user(client, stop):
    while time.monotonic() < stop:
        uid = 900000000 + random.randint(1, 6000)
        h = {"Authorization": init_data(uid)}
        for name, path, hdr in (("tournaments", "/tournaments", None), ("tournament", f"/tournament/{TID}", h),
                                ("lb_tourn", f"/leaderboard/tournament/{TID}", None), ("lb_list", "/leaderboard/list", h),
                                ("lb_global", "/leaderboard/", None)):
            t = time.monotonic()
            try:
                async with client.get(BASE + path, headers=hdr) as r:
                    await r.read()
                    ok = r.status == 200
            except Exception:
                ok = False
            lat.setdefault(name, []).append(time.monotonic() - t)
            if not ok: errs[name] = errs.get(name, 0) + 1

async def main():
    conn = aiohttp.TCPConnector(limit=CONC)
    async with aiohttp.ClientSession(connector=conn, timeout=aiohttp.ClientTimeout(total=30)) as c:
        stop = time.monotonic() + DUR
        await asyncio.gather(*(user(c, stop) for _ in range(CONC)))
    total = sum(len(v) for v in lat.values())
    print(f"conc={CONC} dur={DUR}s requests={total} rps={total/DUR:.0f} errors={sum(errs.values())}")
    for k, v in lat.items():
        v.sort(); n = len(v)
        print(f"  {k:12s} n={n:5d} p50={v[n//2]*1000:7.0f}ms p95={v[int(n*.95)]*1000:7.0f}ms max={v[-1]*1000:7.0f}ms err={errs.get(k,0)}")
asyncio.run(main())
