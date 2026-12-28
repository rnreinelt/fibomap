"""Imitação mínima do pacote MetaTrader5, para --simular e para os testes. Preços inventados."""
import random, time
from types import SimpleNamespace as NS

SECONDS = {"M5": 300, "M15": 900, "H1": 3600, "D1": 86400}


class FakeMT5:
    TIMEFRAME_M5, TIMEFRAME_M15, TIMEFRAME_H1, TIMEFRAME_D1 = "M5", "M15", "H1", "D1"
    ACCOUNT_TRADE_MODE_DEMO = 0
    TRADE_ACTION_DEAL, TRADE_ACTION_PENDING, TRADE_ACTION_REMOVE = 1, 5, 8
    ORDER_TYPE_BUY, ORDER_TYPE_SELL, ORDER_TYPE_BUY_LIMIT, ORDER_TYPE_SELL_LIMIT, ORDER_TYPE_BUY_STOP, ORDER_TYPE_SELL_STOP = range(6)
    POSITION_TYPE_BUY = 0
    ORDER_TIME_DAY = 1
    ORDER_FILLING_FOK, ORDER_FILLING_IOC, ORDER_FILLING_RETURN = 0, 1, 2
    TRADE_RETCODE_PLACED, TRADE_RETCODE_DONE = 10008, 10009

    def __init__(self, trade_mode=0):
        self.trade_mode, self.orders, self.next = trade_mode, [], 1
        rnd, p, t = random.Random(7), 180000, int(time.time()) // 300 * 300
        steps = []
        x = t - 500 * 86400
        while x <= t:
            h = x % 86400
            if time.gmtime(x).tm_wday < 5 and 9 * 3600 <= h < 18 * 3600:
                c = round((p + rnd.uniform(-160, 160)) / 5) * 5
                steps.append((x, p, max(p, c) + 5 * rnd.randint(0, 12), min(p, c) - 5 * rnd.randint(0, 12), c))
                p = c
            x += 300
        self.base = steps or [(t, p, p + 5, p - 5, p)]

    def initialize(self): return True
    def shutdown(self): pass
    def last_error(self): return (1, "simulação")

    def symbol_info(self, s):
        if s not in ("WIN$N", "WINSIM"):
            return None
        return NS(name=s, trade_tick_size=5.0, point=1.0, digits=0, trade_tick_value=1.0, volume_min=1.0,
                  volume_step=1.0, filling_mode=0)

    def symbol_select(self, s, on): return True
    def symbols_get(self): return [NS(name="WIN$N"), NS(name="WINSIM")]

    def copy_rates_from_pos(self, symbol, tf, start, n):
        out = {}
        for t, o, h, l, c in self.base:
            k = t - t % SECONDS[tf]
            b = out.get(k)
            if b:
                b.update(high=max(b["high"], h), low=min(b["low"], l), close=c)
            else:
                out[k] = {"time": k, "open": o, "high": h, "low": l, "close": c}
        return list(out.values())[-n:]

    def symbol_info_tick(self, s):
        c = self.base[-1][4] + 5 * random.randint(-4, 4)
        return NS(bid=c - 5, ask=c + 5, last=c, time=int(time.time()))

    def account_info(self):
        return NS(login=1, server="SIMULAÇÃO", currency="BRL", balance=10000.0, trade_mode=self.trade_mode)

    def terminal_info(self): return NS(connected=True, trade_allowed=True)
    def orders_get(self): return list(self.orders)
    def positions_get(self): return []
    def order_check(self, r): return NS(retcode=0, comment="ok")

    def order_send(self, r):
        if r["action"] == self.TRADE_ACTION_REMOVE:
            self.orders = [o for o in self.orders if o.ticket != r["order"]]
            return NS(retcode=self.TRADE_RETCODE_DONE, order=r["order"], comment="ok")
        self.orders.append(NS(ticket=self.next, symbol=r["symbol"], type=r["type"], volume_current=r["volume"],
                              price_open=r["price"], sl=r["sl"], tp=r["tp"], magic=r["magic"]))
        self.next += 1
        return NS(retcode=self.TRADE_RETCODE_PLACED, order=self.next - 1, comment="ok")
