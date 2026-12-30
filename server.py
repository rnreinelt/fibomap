"""FiboMap ao vivo: ponte local entre o MetaTrader 5 e o navegador.
Roda só em 127.0.0.1. Uso: python server.py [--simular] [--permitir-real] [--max-lotes 1]
"""
import argparse, json, math, secrets, threading, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, urlparse

HERE = Path(__file__).resolve().parent
MAGIC = 618618
TIMEFRAMES = ("M5", "M15", "H1", "D1")


class Refused(Exception):
    pass


class Bridge:
    def __init__(self, mt5, allow_real=False, max_lots=1.0):
        self.mt5, self.allow_real, self.max_lots = mt5, allow_real, max_lots
        self.lock = threading.Lock()
        self.used_ids = set()

    # ---------- leitura ----------
    def info(self, symbol):
        i = self.mt5.symbol_info(symbol)
        if i is None or not self.mt5.symbol_select(symbol, True):
            raise Refused(f"Símbolo '{symbol}' não encontrado no MT5.")
        return self.mt5.symbol_info(symbol)

    def symbols(self, q):
        q = q.upper()
        return [s.name for s in (self.mt5.symbols_get() or []) if q in s.name.upper()][:60]

    def bars(self, symbol, tf, n):
        if tf not in TIMEFRAMES:
            raise Refused("Tempo gráfico inválido.")
        self.info(symbol)
        r = self.mt5.copy_rates_from_pos(symbol, getattr(self.mt5, "TIMEFRAME_" + tf), 0, max(1, min(n, 50000)))
        if r is None or len(r) == 0:
            raise Refused(f"O MT5 não devolveu candles: {self.mt5.last_error()}")
        # o horário do MT5 é o do servidor da corretora
        return [[int(x["time"]) * 1000, float(x["open"]), float(x["high"]), float(x["low"]), float(x["close"])] for x in r]

    def status(self, symbol):
        i = self.info(symbol)
        t = self.mt5.symbol_info_tick(symbol)
        a, term = self.mt5.account_info(), self.mt5.terminal_info()
        if t is None or a is None or term is None:
            raise Refused(f"Sem conexão com o MT5: {self.mt5.last_error()}")
        demo = a.trade_mode == self.mt5.ACCOUNT_TRADE_MODE_DEMO
        orders = [{"ticket": o.ticket, "symbol": o.symbol, "type": o.type, "volume": o.volume_current,
                   "price": o.price_open, "sl": o.sl, "tp": o.tp, "mine": o.magic == MAGIC}
                  for o in (self.mt5.orders_get() or [])]
        positions = [{"ticket": p.ticket, "symbol": p.symbol, "type": p.type, "volume": p.volume,
                      "price": p.price_open, "sl": p.sl, "tp": p.tp, "profit": p.profit, "mine": p.magic == MAGIC}
                     for p in (self.mt5.positions_get() or [])]
        return {"bid": t.bid, "ask": t.ask, "last": t.last or t.bid, "time": int(t.time) * 1000,
                "tick": i.trade_tick_size or i.point, "tickValue": i.trade_tick_value,
                "volMin": i.volume_min, "volStep": i.volume_step,
                "account": {"login": a.login, "server": a.server, "currency": a.currency, "balance": a.balance, "demo": demo},
                "connected": bool(term.connected), "algo": bool(term.trade_allowed),
                "canTrade": demo or self.allow_real, "maxLots": self.max_lots,
                "orders": orders, "positions": positions}

    # ---------- ordens ----------
    def guard(self):
        a, term = self.mt5.account_info(), self.mt5.terminal_info()
        if a is None or term is None:
            raise Refused("Sem conexão com o MT5.")
        if a.trade_mode != self.mt5.ACCOUNT_TRADE_MODE_DEMO and not self.allow_real:
            raise Refused("Conta REAL bloqueada. Para liberar, inicie com --permitir-real.")
        if not term.trade_allowed:
            raise Refused("Ative o botão 'Algo Trading' no MT5.")

    def send(self, request, check=True):
        if check:
            c = self.mt5.order_check(request)
            if c is None or c.retcode != 0:
                raise Refused(f"MT5 recusou: {c.comment if c else self.mt5.last_error()}")
        r = self.mt5.order_send(request)
        if r is None:
            raise Refused(f"Sem resposta do MT5 ({self.mt5.last_error()}). CONFIRA no terminal antes de reenviar.")
        if r.retcode not in (self.mt5.TRADE_RETCODE_DONE, self.mt5.TRADE_RETCODE_PLACED):
            raise Refused(f"MT5 recusou ({r.retcode}): {r.comment}")
        return {"ok": True, "ticket": r.order}

    def order(self, d):
        self.guard()
        symbol, side, rid = str(d["symbol"]), d["side"], str(d["id"])
        i, t = self.info(symbol), self.mt5.symbol_info_tick(symbol)
        price, sl, tp, vol = (float(d[k]) for k in ("price", "sl", "tp", "volume"))
        if side not in ("buy", "sell") or not all(math.isfinite(x) and x > 0 for x in (price, sl, tp, vol)):
            raise Refused("Preço, stop, alvo e lote são obrigatórios.")
        if vol > self.max_lots + 1e-9:
            raise Refused(f"Lote acima do limite de {self.max_lots:g} (--max-lotes).")
        steps = vol / i.volume_step
        if vol < i.volume_min or abs(steps - round(steps)) > 1e-6:
            raise Refused(f"Lote inválido: mínimo {i.volume_min:g}, passo {i.volume_step:g}.")
        size = i.trade_tick_size or i.point
        price, sl, tp = (round(round(x / size) * size, i.digits) for x in (price, sl, tp))
        buy = side == "buy"
        if not (sl < price < tp if buy else tp < price < sl):
            raise Refused("Stop e alvo do lado errado do preço.")
        market = t.ask if buy else t.bid
        if price == market:
            raise Refused("Preço igual ao mercado. Escolha outro ou opere direto no MT5.")
        limit = price < market if buy else price > market
        kind = ("BUY" if buy else "SELL") + ("_LIMIT" if limit else "_STOP")
        if rid in self.used_ids:
            raise Refused("Esta ordem já foi enviada.")
        self.used_ids.add(rid)
        return self.send({"action": self.mt5.TRADE_ACTION_PENDING, "symbol": symbol, "volume": vol,
                          "type": getattr(self.mt5, "ORDER_TYPE_" + kind), "price": price, "sl": sl, "tp": tp,
                          "type_time": self.mt5.ORDER_TIME_DAY, "type_filling": self.mt5.ORDER_FILLING_RETURN,
                          "magic": MAGIC, "comment": "FiboMap"})

    def cancel(self, d):
        self.guard()
        o = next((o for o in (self.mt5.orders_get() or []) if o.ticket == int(d["ticket"]) and o.magic == MAGIC), None)
        if o is None:
            raise Refused("Ordem do FiboMap não encontrada.")
        return self.send({"action": self.mt5.TRADE_ACTION_REMOVE, "order": o.ticket}, check=False)

    def close(self, d):
        self.guard()
        p = next((p for p in (self.mt5.positions_get() or []) if p.ticket == int(d["ticket"]) and p.magic == MAGIC), None)
        if p is None:
            raise Refused("Posição do FiboMap não encontrada.")
        i, t = self.info(p.symbol), self.mt5.symbol_info_tick(p.symbol)
        long = p.type == self.mt5.POSITION_TYPE_BUY
        filling = (self.mt5.ORDER_FILLING_FOK if i.filling_mode & 1 else
                   self.mt5.ORDER_FILLING_IOC if i.filling_mode & 2 else self.mt5.ORDER_FILLING_RETURN)
        return self.send({"action": self.mt5.TRADE_ACTION_DEAL, "symbol": p.symbol, "volume": p.volume,
                          "type": self.mt5.ORDER_TYPE_SELL if long else self.mt5.ORDER_TYPE_BUY,
                          "position": p.ticket, "price": t.bid if long else t.ask, "deviation": 20,
                          "type_filling": filling, "magic": MAGIC, "comment": "FiboMap"})


def make_server(bridge, port, token):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def reply(self, code, body, ctype="application/json"):
            data = body if isinstance(body, bytes) else json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", ctype + "; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Frame-Options", "DENY")
            self.end_headers()
            self.wfile.write(data)

        def local(self):  # barra sites que apontem um domínio para 127.0.0.1
            p = self.server.server_address[1]
            return self.headers.get("Host") in (f"127.0.0.1:{p}", f"localhost:{p}")

        def handle_api(self, fn):
            if not secrets.compare_digest(self.headers.get("X-Token", ""), token):
                return self.reply(403, {"error": "Sessão antiga. Recarregue a página."})
            try:
                with bridge.lock:
                    self.reply(200, fn())
            except Refused as e:
                self.reply(400, {"error": str(e)})
            except (KeyError, ValueError, TypeError):
                self.reply(400, {"error": "Pedido inválido."})

        def do_GET(self):
            if not self.local():
                return self.reply(403, {"error": "host"})
            u = urlparse(self.path)
            q = {k: v[0] for k, v in parse_qs(u.query).items()}
            if u.path == "/theme.css":
                return self.reply(200, (HERE / "theme.css").read_bytes(), "text/css")
            if u.path == "/":
                page = (HERE / "live.html").read_text("utf-8").replace("__TOKEN__", token)
                return self.reply(200, page.encode(), "text/html")
            if u.path in ("/engine.js", "/chart.js", "/myfibs.js"):
                return self.reply(200, (HERE / u.path[1:]).read_bytes(), "text/javascript")
            routes = {"/api/bars": lambda: bridge.bars(q["symbol"], q["tf"], int(q.get("n", 5000))),
                      "/api/status": lambda: bridge.status(q["symbol"]),
                      "/api/symbols": lambda: bridge.symbols(q.get("q", ""))}
            if u.path in routes:
                return self.handle_api(routes[u.path])
            self.reply(404, {"error": "não existe"})

        def do_POST(self):
            if not self.local():
                return self.reply(403, {"error": "host"})
            fn = {"/api/order": bridge.order, "/api/cancel": bridge.cancel, "/api/close": bridge.close}.get(self.path)
            if not fn:
                return self.reply(404, {"error": "não existe"})
            raw = self.rfile.read(min(int(self.headers.get("Content-Length") or 0), 4096))
            self.handle_api(lambda: fn(json.loads(raw)))

    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


def main():
    ap = argparse.ArgumentParser(description="FiboMap ao vivo")
    ap.add_argument("--porta", type=int, default=8618)
    ap.add_argument("--simular", action="store_true", help="dados fictícios, sem MT5")
    ap.add_argument("--permitir-real", action="store_true", help="libera ordens em conta real")
    ap.add_argument("--max-lotes", type=float, default=1.0)
    ap.add_argument("--sem-navegador", action="store_true")
    args = ap.parse_args()
    if args.simular:
        from fake_mt5 import FakeMT5
        mt5 = FakeMT5()
    else:
        try:
            import MetaTrader5 as mt5
        except ImportError:
            raise SystemExit("Instale com:  pip install MetaTrader5   (só Windows)")
    if not mt5.initialize():
        raise SystemExit(f"Não conectei ao MT5: {mt5.last_error()}. Abra o terminal e faça login.")
    srv = make_server(Bridge(mt5, args.permitir_real, args.max_lotes), args.porta, secrets.token_urlsafe(24))
    url = f"http://127.0.0.1:{args.porta}/"
    print("FiboMap em", url, "- feche esta janela para encerrar.")
    if args.permitir_real:
        print("ATENÇÃO: ordens em CONTA REAL liberadas.")
    if not args.sem_navegador:
        webbrowser.open(url)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        mt5.shutdown()


if __name__ == "__main__":
    main()
